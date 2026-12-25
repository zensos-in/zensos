const express = require("express");
const crypto = require("crypto");
const razorpay = require("../utils/razorpay");
const Seller = require("../models/Seller");
const Order = require("../models/Order");
const ParentOrder = require("../models/ParentOrder");
const TransactionLedger = require("../models/TransactionLedger");
const WebhookLog = require("../models/WebhookLog");
const AuditLog = require("../models/AuditLog");
const DeliverySubscription = require("../models/DeliverySubscription");
const auth = require("../middleware/auth");
const { collectKycIssues, isPayoutEligible, recordComplianceEvent } = require("../utils/kycCompliance");
const {
  applyAccountWebhookToSeller,
  applyRouteProductWebhookToSeller,
} = require("../utils/razorpayLinkedAccount");
const { trySendOrderConfirmationForParentOrder } = require("../utils/orderConfirmation");
const {
  getVendorTransferAmountPaise,
  hasProcessedTransfer,
  executeVendorTransfer,
  processSubOrderTransfer,
  recordPlatformCommissionLedger,
  recordVendorTransferLedger,
} = require("../utils/settlement");
const { deductInventoryForOrder } = require("../utils/inventoryService");
const { updateOrderProductReportsStatus } = require("../utils/reportService");

const router = express.Router();

function verifySignature(rawBody, signature, secret) {
  if (!signature || !secret) return false;
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(rawBody);
  return hmac.digest("hex") === signature;
}


router.post("/webhook", async (req, res) => {
  const eventId = req.headers["x-razorpay-event-id"] || req.body?.event_id;
  const signature = req.headers["x-razorpay-signature"];
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || "zensos_webhook_secret_dev";
  const rawBody = req.rawBody || JSON.stringify(req.body);

  if (!eventId) {
    return res.status(400).json({ message: "Missing event ID" });
  }

  const isMockMode = !process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID === "rzp_test_mock_id";
  if (!isMockMode) {
    if (!verifySignature(rawBody, signature, secret)) {
      console.warn(`[Webhook Warning] Signature verification failed for event: ${eventId}`);
      return res.status(400).json({ message: "Invalid signature" });
    }
  }

  let webhookLog;
  try {
    webhookLog = await WebhookLog.create({
      eventId,
      eventType: req.body.event,
      payload: req.body,
      processed: false,
    });
  } catch (error) {
    if (error.code === 11000) {
      console.log(`[Webhook] Duplicate event blocked: ${eventId}`);
      return res.status(200).json({ status: "already_processed" });
    }
    console.error("[Webhook Error] Logging failed:", error);
    return res.status(500).json({ message: "Webhook logging failed" });
  }

  try {
    const event = req.body.event;
    console.log(`[Webhook Logged] Event: ${event} (${eventId})`);

    switch (event) {
      case "payment.captured":
        await handlePaymentCaptured(req.body.payload.payment.entity);
        break;
      case "payment.failed":
        await handlePaymentFailed(req.body.payload.payment.entity);
        break;
      case "transfer.processed":
        await handleTransferProcessed(req.body.payload.transfer.entity);
        break;
      case "transfer.failed":
        await handleTransferFailed(req.body.payload.transfer.entity);
        break;
      case "settlement.processed":
        await handleSettlementProcessed(req.body.payload.settlement.entity);
        break;
      case "refund.processed":
        await handleRefundProcessed(req.body.payload.refund.entity);
        break;
      case "account.activated":
        await handleAccountActivated(req.body.payload.account.entity);
        break;
      case "account.updated":
        await handleAccountUpdated(req.body.payload.account.entity);
        break;
      case "product.route.activated":
      case "product.route.under_review":
      case "product.route.needs_clarification":
      case "product.route.suspended":
      case "product.route.rejected":
        await handleRouteProductEvent(req.body.payload?.product?.entity);
        break;
      default:
        console.log(`[Webhook] Unhandled event: ${event}`);
    }

    webhookLog.processed = true;
    webhookLog.processedAt = new Date();
    await webhookLog.save();
    return res.status(200).json({ status: "ok" });
  } catch (err) {
    console.error(`[Webhook Error] Processing failed for event ${eventId}:`, err);
    webhookLog.error = err.message;
    await webhookLog.save();
    return res.status(500).json({ message: "Webhook processing failed" });
  }
});

async function handlePaymentCaptured(payment) {
  const razorpayOrderId = payment.order_id;
  const razorpayPaymentId = payment.id;

  console.log(`[payment.captured] Processing order: ${razorpayOrderId}`);

  const parentOrder = await ParentOrder.findOne({ razorpayOrderId }).populate("subOrders");
  if (!parentOrder) {
    // Check if this payment belongs to a ₹200 Delivery Add-on purchase
    const addonDoc = await DeliverySubscription.findOne({ orderId: razorpayOrderId });
    if (addonDoc) {
      console.log(`[payment.captured] Found Delivery Add-on order: ${razorpayOrderId}`);
      const seller = await Seller.findById(addonDoc.seller);
      if (seller) {
        const now = new Date();
        const expiresAt = seller.subscriptionEndDate || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        addonDoc.status = "ACTIVE";
        addonDoc.paymentId = razorpayPaymentId;
        addonDoc.activatedAt = now;
        addonDoc.expiresAt = expiresAt;
        addonDoc.mainSubscriptionEndDate = seller.subscriptionEndDate;
        await addonDoc.save();

        seller.deliveryAddonStatus = "ACTIVE";
        seller.deliveryAddonExpiresAt = expiresAt;
        await seller.save();

        console.log(`[payment.captured] Activated Delivery Add-on for seller: ${seller._id}`);
      }
      return;
    }

    // Check if this payment belongs to a Subscription purchase
    const Subscription = require("../models/Subscription");
    const subscriptionDoc = await Subscription.findOne({ orderId: razorpayOrderId });
    if (subscriptionDoc) {
      console.log(`[payment.captured] Found Subscription order: ${razorpayOrderId}`);
      if (subscriptionDoc.status !== "ACTIVE") {
        const seller = await Seller.findById(subscriptionDoc.seller);
        if (seller) {
          const { activateSubscriptionRecord } = require("./subscriptionRoutes");
          await activateSubscriptionRecord(subscriptionDoc, seller, razorpayPaymentId);
          console.log(`[payment.captured] Activated Subscription for seller: ${seller._id}`);
        }
      }
      return;
    }

    console.warn(`[payment.captured] No ParentOrder, DeliverySubscription or Subscription found for ID: ${razorpayOrderId}`);
    return;
  }

  if (parentOrder.paymentStatus === "paid") {
    console.log(`[payment.captured] Parent order already paid: ${razorpayOrderId}`);
    for (const subOrder of parentOrder.subOrders) {
      if (subOrder.paymentStatus !== "paid") {
        subOrder.paymentStatus = "paid";
        await subOrder.save();
        await updateOrderProductReportsStatus(subOrder._id, "paid");
      }
      // Skip sub-orders whose transfer is already handled by order-level Route embed
      if (subOrder.transferStatus !== "pending" && subOrder.transferStatus !== "processed") {
        await processSubOrderTransfer(subOrder, parentOrder.razorpayPaymentId || razorpayPaymentId);
      }
    }
    await trySendOrderConfirmationForParentOrder(parentOrder._id);
    return;
  }

  parentOrder.paymentStatus = "paid";
  parentOrder.razorpayPaymentId = razorpayPaymentId;
  await parentOrder.save();

  for (const subOrder of parentOrder.subOrders) {
    subOrder.paymentStatus = "paid";
    await subOrder.save();
    await updateOrderProductReportsStatus(subOrder._id, "paid");
    await deductInventoryForOrder(subOrder);
    // Sub-orders with transferStatus "pending" have their Route transfer embedded in the
    // Razorpay order — Razorpay auto-fires the split on capture and the transfer.processed
    // webhook reconciles it. Only trigger a manual Route transfer for the rest.
    if (subOrder.transferStatus !== "pending") {
      await processSubOrderTransfer(subOrder, razorpayPaymentId);
    }
  }

  await trySendOrderConfirmationForParentOrder(parentOrder._id);
}

async function handlePaymentFailed(payment) {
  const razorpayOrderId = payment.order_id;
  console.log(`[payment.failed] Order ID: ${razorpayOrderId}`);

  const parentOrder = await ParentOrder.findOne({ razorpayOrderId }).populate("subOrders");
  if (!parentOrder) return;

  parentOrder.paymentStatus = "failed";
  await parentOrder.save();

  for (const subOrder of parentOrder.subOrders) {
    subOrder.paymentStatus = "cancelled";
    subOrder.transferStatus = "untransferred";
    await subOrder.save();
    await updateOrderProductReportsStatus(subOrder._id, "cancelled");
  }
}

async function handleTransferProcessed(transfer) {
  const transferId = transfer.id;
  const subOrderId = transfer.notes?.sub_order_id;
  console.log(`[transfer.processed] Transfer ID: ${transferId}, sub-order hint: ${subOrderId || "none"}`);

  // Primary path: order-level transfers embed sub_order_id in notes for direct lookup
  let subOrder = null;
  if (subOrderId) {
    subOrder = await Order.findById(subOrderId);
  }

  // Fallback: post-payment Route transfers are matched by the stored transferId field
  if (!subOrder) {
    subOrder = await Order.findOne({ transferId });
  }

  if (!subOrder) {
    console.warn(`[transfer.processed] No sub-order found for transfer ${transferId}`);
    return;
  }

  subOrder.transferId = transferId;
  subOrder.transferStatus = "processed";
  subOrder.settlementStatus = "processed";
  subOrder.settlementReferenceIds = Array.from(
    new Set([...(subOrder.settlementReferenceIds || []), transferId].filter(Boolean))
  );
  await subOrder.save();

  // Record ledger entries (both helpers are idempotent — safe to call on webhook retries)
  const seller = await Seller.findById(subOrder.seller);
  if (seller) {
    const transferAmountPaise = transfer.amount || getVendorTransferAmountPaise(subOrder);
    await recordVendorTransferLedger({ subOrder, seller, transferId, transferAmountPaise });
    await recordPlatformCommissionLedger({ subOrder, status: "settled" });
  }
}

async function handleTransferFailed(transfer) {
  const transferId = transfer.id;
  console.log(`[transfer.failed] Transfer ID: ${transferId}`);

  const subOrder = await Order.findOne({ transferId });
  if (subOrder) {
    subOrder.transferStatus = "failed";
    subOrder.settlementStatus = "failed";
    await subOrder.save();
  }
}

async function handleSettlementProcessed(settlement) {
  console.log(`[settlement.processed] Settlement ID: ${settlement.id}, Amount: ${settlement.amount}`);
}

async function handleRefundProcessed(refund) {
  const paymentId = refund.payment_id;
  const refundId = refund.id;
  console.log(`[refund.processed] Payment: ${paymentId}, Refund: ${refundId}`);

  const parentOrder = await ParentOrder.findOne({ razorpayPaymentId: paymentId }).populate("subOrders");
  if (!parentOrder) return;

  for (const subOrder of parentOrder.subOrders) {
    if (subOrder.paymentStatus !== "paid" && subOrder.paymentStatus !== "delivered") continue;

    subOrder.paymentStatus = "cancelled";
    if (subOrder.transferId) {
      subOrder.transferStatus = "reversed";
      subOrder.settlementStatus = "reversed";
    }
    await subOrder.save();

    const vendorSharePaise = getVendorTransferAmountPaise(subOrder);
    await TransactionLedger.create({
      orderId: subOrder._id,
      sellerId: subOrder.seller,
      amountPaise: vendorSharePaise,
      type: "debit",
      purpose: "refund",
      status: "reversed",
      razorpayTransferId: subOrder.transferId || "",
    });
  }
}

async function handleAccountActivated(account) {
  const razorpayAccountId = account.id;
  console.log(`[account.activated] Razorpay linked account: ${razorpayAccountId}`);

  const seller = await Seller.findOne({ razorpayAccountId });
  if (seller) {
    applyAccountWebhookToSeller(seller, account);
    await seller.save();
  }
}

async function handleAccountUpdated(account) {
  const razorpayAccountId = account.id;
  console.log(`[account.updated] Razorpay linked account: ${razorpayAccountId}`);

  const seller = await Seller.findOne({ razorpayAccountId });
  if (seller) {
    applyAccountWebhookToSeller(seller, account);
    await seller.save();
  }
}

async function handleRouteProductEvent(product) {
  const razorpayAccountId = product?.account_id;
  if (!razorpayAccountId) {
    console.warn("[product.route.*] Missing account_id in webhook payload");
    return;
  }
  console.log(
    `[product.route.*] Account: ${razorpayAccountId}, Product: ${product.id || "n/a"}, Status: ${product.activation_status || product.status || "n/a"}`
  );

  const seller = await Seller.findOne({ razorpayAccountId });
  if (seller) {
    applyRouteProductWebhookToSeller(seller, product);
    await seller.save();
  }
}

router.post("/retry-transfer/:orderId", auth, async (req, res) => {
  try {
    const subOrder = await Order.findById(req.params.orderId).populate("parentOrder");
    if (!subOrder) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (String(subOrder.seller) !== String(req.sellerId)) {
      return res.status(403).json({ message: "Not authorized to retry transfer for this order" });
    }

    if (hasProcessedTransfer(subOrder)) {
      return res.status(400).json({ message: "Vendor settlement already completed for this order" });
    }

    const paymentId = subOrder.parentOrder?.razorpayPaymentId;
    if (!paymentId) {
      return res.status(400).json({ message: "Order payment has not been captured yet" });
    }

    if (subOrder.paymentStatus !== "paid" && subOrder.paymentStatus !== "delivered") {
      return res.status(400).json({ message: "Transfer can only be retried for paid orders" });
    }

    await processSubOrderTransfer(subOrder, paymentId);
    const refreshed = await Order.findById(subOrder._id);

    if (refreshed.transferStatus === "failed") {
      return res.status(500).json({ message: "Transfer retry failed", subOrder: refreshed });
    }

    return res.json({ message: "Vendor settlement completed", subOrder: refreshed });
  } catch (error) {
    console.error("[Manual Retry Error]:", error);
    return res.status(500).json({ message: "Could not execute transfer retry", error: error.message });
  }
});

router.post("/refund/:orderId", auth, async (req, res) => {
  try {
    const subOrder = await Order.findById(req.params.orderId).populate("parentOrder");
    if (!subOrder) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (String(subOrder.seller) !== String(req.sellerId)) {
      return res.status(403).json({ message: "Not authorized to refund this order" });
    }

    if (subOrder.paymentStatus !== "paid" && subOrder.paymentStatus !== "delivered") {
      return res.status(400).json({ message: "Can only refund paid orders" });
    }

    const paymentId = subOrder.parentOrder?.razorpayPaymentId;
    if (!paymentId) {
      return res.status(400).json({ message: "No payment record for this order" });
    }

    const vendorSharePaise = getVendorTransferAmountPaise(subOrder);
    const isMock = !process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID === "rzp_test_mock_id";

    if (subOrder.transferId) {
      if (isMock) {
        await razorpay.transfers.reverse(subOrder.transferId, { amount: vendorSharePaise });
      } else {
        try {
          await new Promise((resolve, reject) => {
            const r = require("https").request(
              `https://api.razorpay.com/v1/transfers/${subOrder.transferId}/reversals`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization:
                    "Basic " +
                    Buffer.from(
                      process.env.RAZORPAY_KEY_ID + ":" + process.env.RAZORPAY_KEY_SECRET
                    ).toString("base64"),
                },
              },
              (apiRes) => {
                let data = "";
                apiRes.on("data", (chunk) => (data += chunk));
                apiRes.on("end", () => resolve(JSON.parse(data)));
              }
            );
            r.on("error", reject);
            r.write(JSON.stringify({ amount: vendorSharePaise }));
            r.end();
          });
        } catch (err) {
          console.warn("Linked transfer reversal error:", err.message);
        }
      }
    }

    subOrder.paymentStatus = "cancelled";
    subOrder.transferStatus = subOrder.transferId ? "reversed" : subOrder.transferStatus;
    subOrder.settlementStatus = subOrder.transferId ? "reversed" : subOrder.settlementStatus;
    await subOrder.save();

    await TransactionLedger.create({
      orderId: subOrder._id,
      sellerId: subOrder.seller,
      amountPaise: vendorSharePaise,
      type: "debit",
      purpose: "refund",
      status: "reversed",
      razorpayTransferId: subOrder.transferId || "",
    });

    await AuditLog.create({
      action: "seller_refund_transfer_reversal",
      actorType: "seller",
      actorId: String(req.sellerId),
      targetType: "order",
      targetId: String(subOrder._id),
      metadata: {
        amountPaise: vendorSharePaise,
        razorpayTransferId: subOrder.transferId || "",
      },
    });

    return res.json({ message: "Order refund and vendor transfer reversal completed", subOrder });
  } catch (error) {
    console.error("[Refund Error]:", error);
    return res.status(500).json({ message: "Could not trigger refund", error: error.message });
  }
});

module.exports = router;

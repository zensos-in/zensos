const express = require("express");
const jwt = require("jsonwebtoken");
const Seller = require("../models/Seller");
const RegistrationLead = require("../models/RegistrationLead");
const Appointment = require("../models/Appointment");
const { ADMIN_SELLER_OMIT, toAdminSellerView } = require("../utils/adminSellerView");
const { canDecrypt, decryptObject } = require("../utils/encryption");
const { sendSubscriptionReminderEmail } = require("../utils/mailer");

const router = express.Router();

function issueAdminToken(username) {
  return jwt.sign(
    { role: "admin", username },
    process.env.JWT_SECRET || "dev_secret",
    { expiresIn: "12h" }
  );
}

function adminAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    return res.status(401).json({ message: "Admin token missing" });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || "dev_secret");
    if (payload?.role !== "admin") {
      return res.status(403).json({ message: "Admin access required" });
    }
    req.adminUsername = payload.username || "admin";
    return next();
  } catch (_error) {
    return res.status(401).json({ message: "Invalid or expired admin token" });
  }
}

router.post("/login", (req, res) => {
  const { username, password } = req.body || {};
  const expectedUsername = process.env.ADMIN_USERNAME || "admin";
  const expectedPassword = process.env.ADMIN_PASSWORD || "admin123";

  if (username !== expectedUsername || password !== expectedPassword) {
    return res.status(401).json({ message: "Invalid admin credentials" });
  }

  const token = issueAdminToken(expectedUsername);
  return res.json({ token, username: expectedUsername });
});

router.get("/registration-leads", adminAuth, async (req, res) => {
  const requestedPage = Number(req.query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1000000
    ? requestedPage : 1;
  const limit = 50;
  try {
    const [leads, total] = await Promise.all([
      RegistrationLead.find().select("email phone createdAt").sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      RegistrationLead.countDocuments(),
    ]);
    return res.json({
      leads: leads.map((lead) => decryptObject(lead, ["email", "phone"])),
      total,
      page,
      limit,
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch registration leads" });
  }
});

router.get("/appointments", adminAuth, async (req, res) => {
  const requestedPage = Number(req.query.page);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1000000
    ? requestedPage : 1;
  const limit = 50;
  try {
    const [appointments, total] = await Promise.all([
      Appointment.find()
        .select("name email phone preferredDate preferredTime status notes createdAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Appointment.countDocuments(),
    ]);
    return res.json({
      appointments: appointments.map((item) => decryptObject(item, ["name", "email", "phone"])),
      total,
      page,
      limit,
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch booked demos" });
  }
});

router.patch("/appointments/:id/status", adminAuth, async (req, res) => {
  try {
    const { status, notes } = req.body || {};
    const updateData = {};
    if (status && ["pending", "contacted", "completed", "cancelled"].includes(status)) {
      updateData.status = status;
    }
    if (typeof notes === "string") {
      updateData.notes = notes;
    }
    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id,
      { $set: updateData },
      { new: true }
    ).lean();
    if (!appointment) {
      return res.status(404).json({ message: "Appointment not found" });
    }
    return res.json({
      success: true,
      appointment: decryptObject(appointment, ["name", "email", "phone"]),
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to update appointment status" });
  }
});

router.get("/sellers", adminAuth, async (req, res) => {
  try {
    const status = String(req.query.status || "pending").trim();
    const query =
      status && ["pending", "approved", "rejected", "suspended"].includes(status)
        ? { approvalStatus: status }
        : {};

    const sellers = await Seller.find(query)
      .select(ADMIN_SELLER_OMIT)
      .sort({ createdAt: -1 });

    return res.json({
      sellers: sellers.map((seller) => toAdminSellerView(seller)),
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch sellers" });
  }
});

router.get("/sellers/:sellerId", adminAuth, async (req, res) => {
  try {
    const seller = await Seller.findById(req.params.sellerId).select(ADMIN_SELLER_OMIT);

    if (!seller) {
      return res.status(404).json({ message: "Seller not found" });
    }

    return res.json({ seller: toAdminSellerView(seller) });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch seller details" });
  }
});

const TransactionLedger = require("../models/TransactionLedger");
const Order = require("../models/Order");
const AuditLog = require("../models/AuditLog");
const razorpay = require("../utils/razorpay");
const {
  collectKycIssues,
  isPayoutEligible,
  recordComplianceEvent,
} = require("../utils/kycCompliance");
const {
  collectLinkedAccountBlockers,
  fetchAccount,
  fetchRouteProduct,
  fetchStakeholders,
  provisionVendorLinkedAccount,
  resolveAccountStatus,
  syncLinkedAccountOnboardingStatus,
} = require("../utils/razorpayLinkedAccount");
const {
  getPlatformCommissionPercentage,
  normalizeCommissionPercentage,
  setPlatformCommissionPercentage,
} = require("../utils/platformSettings");
const {
  executeVendorTransfer,
  hasProcessedTransfer,
  recordPlatformCommissionLedger,
  recordVendorTransferLedger,
} = require("../utils/settlement");

router.patch("/sellers/:sellerId/approval", adminAuth, async (req, res) => {
  try {
    const { status } = req.body || {};
    if (!["approved", "rejected", "pending", "suspended"].includes(status)) {
      return res.status(400).json({ message: "Invalid approval status" });
    }

    const seller = await Seller.findById(req.params.sellerId);
    if (!seller) {
      return res.status(404).json({ message: "Seller not found" });
    }

    seller.approvalStatus = status;
    syncLinkedAccountOnboardingStatus(seller);

    if (status === "approved") {
      const rawEncryptedChecks = [
        ["phone", seller.get("phone", null, { getters: false })],
        ["businessEmail", seller.get("businessEmail", null, { getters: false })],
        ["businessAddress", seller.get("businessAddress", null, { getters: false })],
        ["pan", seller.kycDetailsEncrypted?.pan],
        ["bankAccountNumber", seller.kycDetailsEncrypted?.bankAccountNumber],
      ];
      const undecryptableFields = rawEncryptedChecks
        .filter(([, rawValue]) => rawValue && !canDecrypt(rawValue))
        .map(([field]) => field);

      if (undecryptableFields.length > 0) {
        return res.status(500).json({
          message:
            "Unable to decrypt seller KYC/contact fields. Verify that FINANCIAL_ENCRYPTION_KEY / ENCRYPTION_KEY (and JWT_SECRET) match the key used when this seller registered.",
          detail: `Decryption failed for: ${undecryptableFields.join(", ")}. No changes were saved.`,
        });
      }

      const approvalBlockers = collectLinkedAccountBlockers(seller);
      if (approvalBlockers.length > 0) {
        seller.approvalStatus = "pending";
        seller.storePublished = false;
        seller.payoutStatus = "blocked";
        seller.linkedAccountOnboardingStatus = "kyc_incomplete";
        recordComplianceEvent(seller, "approval_blocked_incomplete_kyc", req.adminUsername || "admin", {
          missingFields: approvalBlockers,
        });
        await seller.save();
        return res.status(400).json({
          message: "Cannot approve seller until mandatory PAN, KYC documents, bank details, and business contact fields are verified.",
          missingFields: approvalBlockers,
        });
      }

      seller.storePublished = true;
      seller.publishRequestedAt = seller.publishRequestedAt || new Date();
      seller.approvedAt = new Date();
      seller.approvedBy = req.adminUsername || "admin";
      seller.onboardingProgress = "approved";
      seller.linkedAccountOnboardingStatus = "linked_account_pending";

      try {
        await provisionVendorLinkedAccount(seller, { actor: req.adminUsername || "admin" });
      } catch (err) {
        console.error("[Admin Approval] Razorpay linked account provisioning failed:", err.message);
        seller.storePublished = false;
        seller.approvalStatus = "pending";
        seller.onboardingProgress = "kyc_verified";
        await seller.save();
        const refreshedOnError = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
        return res.status(502).json({
          message: "Seller KYC is verified, but Razorpay linked account creation failed. Approval was not completed.",
          detail: err.message,
          missingFields: err.missingFields || [],
          linkedAccountOnboardingStatus: seller.linkedAccountOnboardingStatus,
          seller: toAdminSellerView(refreshedOnError),
        });
      }

      if (seller.razorpayAccountId && seller.razorpayAccountStatus === "active") {
        seller.payoutStatus = "enabled";
      }

      // Initialize free trial if this is the first successful publication
      if (seller.trialStatus === "not_started" && !seller.trialStartedAt && !seller.trialEndsAt) {
        const now = new Date();
        const trialDuration = 15 * 24 * 60 * 60 * 1000;
        const trialEnds = new Date(now.getTime() + trialDuration);

        const resUpdate = await Seller.updateOne(
          {
            _id: seller._id,
            trialStartedAt: null,
            trialEndsAt: null,
            trialStatus: "not_started"
          },
          {
            $set: {
              trialStartedAt: now,
              trialEndsAt: trialEnds,
              trialStatus: "active"
            }
          }
        );
        if (resUpdate.modifiedCount > 0) {
          seller.trialStartedAt = now;
          seller.trialEndsAt = trialEnds;
          seller.trialStatus = "active";
        } else {
          const updatedSeller = await Seller.findById(seller._id).select("trialStartedAt trialEndsAt trialStatus");
          if (updatedSeller) {
            seller.trialStartedAt = updatedSeller.trialStartedAt;
            seller.trialEndsAt = updatedSeller.trialEndsAt;
            seller.trialStatus = updatedSeller.trialStatus;
          }
        }
      }
    } else if (status === "suspended") {
      seller.storePublished = false;
      seller.razorpayAccountStatus = "suspended";
      seller.payoutStatus = "suspended";
    } else {
      seller.storePublished = false;
      seller.payoutStatus = "blocked";
      if (status === "pending") {
        seller.publishRequestedAt = new Date();
      }
      seller.approvedAt = null;
      seller.approvedBy = "";
      syncLinkedAccountOnboardingStatus(seller);
    }

    await seller.save();

    if (seller.storePublished) {
      const phoneDigits = String(seller.phone || "").replace(/\D/g, "");
      if (/^(?:91)?\d{10}$/.test(phoneDigits)) {
        try {
          await RegistrationLead.deleteMany({ phone: `+91${phoneDigits.slice(-10)}` });
        } catch (error) {
          console.error("Unable to remove approved seller from registration leads:", error);
        }
      }
    }

    const refreshed = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);

    return res.json({
      seller: toAdminSellerView(refreshed),
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to update seller approval" });
  }
});

// ─── ADMIN: Fetch Financial Ledgers ─────────────────────────────────────
router.patch("/sellers/:sellerId/kyc", adminAuth, async (req, res) => {
  try {
    const { panVerificationStatus, kycStatus, note } = req.body || {};
    if (
      panVerificationStatus &&
      !["pending", "verified", "rejected"].includes(panVerificationStatus)
    ) {
      return res.status(400).json({ message: "Invalid PAN verification status" });
    }
    if (kycStatus && !["incomplete", "pending", "verified", "rejected"].includes(kycStatus)) {
      return res.status(400).json({ message: "Invalid KYC status" });
    }

    const seller = await Seller.findById(req.params.sellerId);
    if (!seller) {
      return res.status(404).json({ message: "Seller not found" });
    }

    const blockers = collectKycIssues(seller, { requireBank: true, requireDocuments: true });
    if ((panVerificationStatus === "verified" || kycStatus === "verified") && blockers.length > 0) {
      return res.status(400).json({
        message: "Cannot verify KYC until mandatory PAN, holder name, documents, and bank details are present.",
        missingFields: blockers,
      });
    }

    if (panVerificationStatus) seller.panVerificationStatus = panVerificationStatus;
    if (kycStatus) seller.kycStatus = kycStatus;

    if (seller.panVerificationStatus === "verified" && seller.kycStatus === "verified") {
      seller.onboardingProgress = "kyc_verified";
      if (seller.razorpayAccountStatus === "active") {
        seller.payoutStatus = "enabled";
        seller.linkedAccountOnboardingStatus = "payout_enabled";
      }
    } else {
      seller.payoutStatus = "blocked";
      syncLinkedAccountOnboardingStatus(seller);
    }

    recordComplianceEvent(seller, "admin_kyc_status_update", req.adminUsername || "admin", {
      panVerificationStatus: seller.panVerificationStatus,
      kycStatus: seller.kycStatus,
      note: String(note || "").trim(),
    });

    await seller.save();
    const refreshed = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
    return res.json({ seller: toAdminSellerView(refreshed) });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to update seller KYC status" });
  }
});

router.get("/financial-ledger", adminAuth, async (req, res) => {
  try {
    const ledgers = await TransactionLedger.find({})
      .populate("orderId", "_id customerName amount deliveryCharge")
      .populate("sellerId", "_id businessName slug")
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json({ ledgers });
  } catch (error) {
    return res.status(500).json({ message: "Unable to fetch financial ledgers" });
  }
});

// ─── ADMIN: Fetch Outgoing Transfers & Statuses ─────────────────────────
router.get("/platform-settings", adminAuth, async (_req, res) => {
  try {
    const commissionPercentage = await getPlatformCommissionPercentage();
    return res.json({ commissionPercentage, commissionMode: "added" });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch platform settings" });
  }
});

router.patch("/platform-settings/commission", adminAuth, async (req, res) => {
  try {
    const rawPercentage = req.body?.commissionPercentage;
    if (!Number.isFinite(Number(rawPercentage))) {
      return res.status(400).json({ message: "Commission percentage must be a number" });
    }

    const commissionPercentage = normalizeCommissionPercentage(rawPercentage);
    if (commissionPercentage < 0 || commissionPercentage > 100) {
      return res.status(400).json({ message: "Commission percentage must be between 0 and 100" });
    }

    const previousPercentage = await getPlatformCommissionPercentage();
    await setPlatformCommissionPercentage(commissionPercentage, req.adminUsername || "admin");

    await AuditLog.create({
      action: "platform_commission_updated",
      actorType: "admin",
      actorId: req.adminUsername || "admin",
      targetType: "platform_setting",
      targetId: "platform_commission_percentage",
      metadata: { previousPercentage, nextPercentage: commissionPercentage },
    });

    return res.json({ commissionPercentage, commissionMode: "added" });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to update platform commission" });
  }
});

router.get("/platform-revenue", adminAuth, async (req, res) => {
  try {
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    const createdAt = {};
    if (from && !Number.isNaN(from.getTime())) createdAt.$gte = from;
    if (to && !Number.isNaN(to.getTime())) createdAt.$lte = to;

    const ledgerQuery = { sellerId: null, purpose: "platform_commission", type: "credit" };
    if (Object.keys(createdAt).length > 0) ledgerQuery.createdAt = createdAt;

    const ledgers = await TransactionLedger.find(ledgerQuery)
      .populate({
        path: "orderId",
        select: "_id seller platformFeePaise grossAmountPaise vendorAmountPaise settlementStatus transferStatus createdAt",
        populate: { path: "seller", select: "_id businessName slug" },
      })
      .sort({ createdAt: -1 })
      .limit(500);

    const totalPlatformRevenuePaise = ledgers.reduce(
      (sum, log) => sum + Math.max(0, Number(log.amountPaise) || 0),
      0
    );
    const revenueByVendorMap = new Map();
    const revenueByDateMap = new Map();

    for (const log of ledgers) {
      const seller = log.orderId?.seller;
      const sellerId = seller?._id?.toString?.() || "unknown";
      const vendor = revenueByVendorMap.get(sellerId) || {
        sellerId,
        businessName: seller?.businessName || "Unknown vendor",
        slug: seller?.slug || "",
        revenue: 0,
        orders: 0,
      };
      vendor.revenue += log.amountPaise / 100;
      vendor.orders += 1;
      revenueByVendorMap.set(sellerId, vendor);

      const date = new Date(log.createdAt).toISOString().slice(0, 10);
      revenueByDateMap.set(date, (revenueByDateMap.get(date) || 0) + log.amountPaise / 100);
    }

    const settlementTracking = await Order.aggregate([
      { $match: { paymentMethod: "prepaid" } },
      {
        $group: {
          _id: "$settlementStatus",
          count: { $sum: 1 },
          vendorAmountPaise: { $sum: "$vendorAmountPaise" },
          platformFeePaise: { $sum: "$platformFeePaise" },
        },
      },
    ]);

    return res.json({
      currentCommissionPercentage: await getPlatformCommissionPercentage(),
      totalPlatformRevenue: totalPlatformRevenuePaise / 100,
      revenueByDate: Array.from(revenueByDateMap.entries()).map(([date, revenue]) => ({ date, revenue })),
      revenueByVendor: Array.from(revenueByVendorMap.values()).sort((a, b) => b.revenue - a.revenue),
      settlementTracking: settlementTracking.map((row) => ({
        status: row._id || "unsettled",
        count: row.count,
        vendorAmount: (row.vendorAmountPaise || 0) / 100,
        platformFee: (row.platformFeePaise || 0) / 100,
      })),
      ledgers,
    });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch platform revenue" });
  }
});

router.get("/settlement-logs", adminAuth, async (_req, res) => {
  try {
    const settlements = await Order.find({ paymentMethod: "prepaid" })
      .populate("seller", "_id businessName slug razorpayAccountId razorpayAccountStatus")
      .populate("parentOrder", "_id razorpayPaymentId razorpayOrderId")
      .sort({ createdAt: -1 })
      .limit(200);

    return res.json({ settlements });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch settlement logs" });
  }
});

router.post("/settlements/:orderId/retry", adminAuth, async (req, res) => {
  try {
    const subOrder = await Order.findById(req.params.orderId).populate("parentOrder");
    if (!subOrder) return res.status(404).json({ message: "Order not found" });
    if (hasProcessedTransfer(subOrder)) {
      return res.status(400).json({ message: "Vendor settlement already completed for this order" });
    }
    if (subOrder.paymentStatus !== "paid" && subOrder.paymentStatus !== "delivered") {
      return res.status(400).json({ message: "Transfer can only be retried for paid orders" });
    }

    const paymentId = subOrder.parentOrder?.razorpayPaymentId;
    if (!paymentId) return res.status(400).json({ message: "Order payment has not been captured yet" });

    const seller = await Seller.findById(subOrder.seller);
    if (!seller) return res.status(404).json({ message: "Seller not found" });
    if (!seller.razorpayAccountId || seller.razorpayAccountStatus !== "active" || !isPayoutEligible(seller)) {
      return res.status(400).json({ message: "Seller linked account or KYC is not payout eligible" });
    }

    subOrder.transferStatus = "pending";
    subOrder.settlementStatus = "pending";
    await subOrder.save();

    const result = await executeVendorTransfer(razorpay, { paymentId, seller, subOrder });
    if (!result.skipped) {
      subOrder.transferId = result.transferId;
      subOrder.transferStatus = "processed";
      subOrder.settlementStatus = "processed";
      subOrder.settlementReferenceIds = Array.from(
        new Set([...(subOrder.settlementReferenceIds || []), result.transferId].filter(Boolean))
      );
      await subOrder.save();
      await recordVendorTransferLedger({
        subOrder,
        seller,
        transferId: result.transferId,
        transferAmountPaise: result.transferAmountPaise,
      });
      await recordPlatformCommissionLedger({ subOrder, status: "settled" });
    }

    await AuditLog.create({
      action: "admin_settlement_retry",
      actorType: "admin",
      actorId: req.adminUsername || "admin",
      targetType: "order",
      targetId: String(subOrder._id),
      metadata: {
        razorpayPaymentId: paymentId,
        transferId: subOrder.transferId || result.transferId || "",
        vendorAmountPaise: subOrder.vendorAmountPaise,
      },
    });

    return res.json({ message: "Settlement retry completed", settlement: subOrder });
  } catch (error) {
    return res.status(500).json({ message: "Unable to retry settlement", error: error.message });
  }
});

router.get("/audit-logs", adminAuth, async (_req, res) => {
  try {
    const logs = await AuditLog.find({}).sort({ createdAt: -1 }).limit(200);
    return res.json({ logs });
  } catch (_error) {
    return res.status(500).json({ message: "Unable to fetch audit logs" });
  }
});

router.get("/transfers", adminAuth, async (req, res) => {
  try {
    const orders = await Order.find({ paymentMethod: "prepaid" })
      .populate("seller", "_id businessName razorpayAccountId")
      .populate("parentOrder", "_id razorpayPaymentId")
      .sort({ createdAt: -1 })
      .limit(100);

    return res.json({ transfers: orders });
  } catch (error) {
    return res.status(500).json({ message: "Unable to fetch transfers" });
  }
});

router.post("/sellers/:sellerId/linked-account/retry", adminAuth, async (req, res) => {
  let seller;
  try {
    seller = await Seller.findById(req.params.sellerId);
    if (!seller) {
      return res.status(404).json({ message: "Seller not found" });
    }

    if (seller.approvalStatus !== "approved") {
      return res.status(400).json({ message: "Linked account provisioning requires an approved seller." });
    }

    const blockers = collectLinkedAccountBlockers(seller);
    if (blockers.length > 0) {
      return res.status(400).json({
        message: "Seller KYC is incomplete for Razorpay linked account creation.",
        missingFields: blockers,
      });
    }

    await provisionVendorLinkedAccount(seller, {
      actor: req.adminUsername || "admin",
      force: true,
    });
    await seller.save();

    const refreshed = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
    return res.json({
      message: "Razorpay linked account provisioning completed.",
      seller: toAdminSellerView(refreshed),
    });
  } catch (error) {
    let refreshedOnError = null;
    if (seller) {
      await seller.save();
      refreshedOnError = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
    }
    return res.status(error.statusCode === 400 ? 400 : 502).json({
      message: "Razorpay linked account provisioning failed.",
      detail: error.message,
      missingFields: error.missingFields || [],
      ...(refreshedOnError ? { seller: toAdminSellerView(refreshedOnError) } : {}),
    });
  }
});

router.post("/sellers/:sellerId/send-subscription-email", adminAuth, async (req, res) => {
  try {
    const seller = await Seller.findById(req.params.sellerId);
    if (!seller) {
      return res.status(404).json({ message: "Seller not found" });
    }
    
    if (!seller.businessEmail) {
      return res.status(400).json({ message: "Seller does not have an email address" });
    }

    const FRONTEND_URL = req.body.frontendUrl || req.headers.origin || process.env.FRONTEND_URL || "https://www.zensos.in";
    
    await sendSubscriptionReminderEmail({
      email: seller.businessEmail,
      businessName: seller.businessName,
      planName: seller.currentPlan || "Starter",
      status: seller.subscriptionStatus,
      endDate: seller.subscriptionEndDate || seller.trialEndDate,
      dashboardUrl: `${FRONTEND_URL}/dashboard`
    });

    return res.json({ message: "Subscription reminder email sent successfully" });
  } catch (error) {
    console.error("[send-subscription-email]", error);
    return res.status(500).json({ message: "Unable to send subscription reminder email", error: error.message });
  }
});

// ─── PATCH /sellers/:sellerId/razorpay-account — Manually link Razorpay account ─
// Used when Razorpay's "email already exists" error blocks automatic provisioning.
// Admin pastes the existing acc_XXXXXX ID from the Razorpay dashboard.
router.patch("/sellers/:sellerId/razorpay-account", adminAuth, async (req, res) => {
  try {
    const { razorpayAccountId } = req.body;
    if (!razorpayAccountId || typeof razorpayAccountId !== "string" || !razorpayAccountId.trim()) {
      return res.status(400).json({ message: "razorpayAccountId is required." });
    }

    const seller = await Seller.findById(req.params.sellerId);
    if (!seller) return res.status(404).json({ message: "Seller not found." });

    const trimmedId = razorpayAccountId.trim();
    if (!/^acc_[A-Za-z0-9]+$/.test(trimmedId)) {
      return res.status(400).json({ message: "Invalid Razorpay linked account ID format (expected acc_...)." });
    }

    let remoteStatus = "pending";
    let rawAccountStatus = "";
    let activationStatus = "";
    let discoveredStakeholderId = "";
    let discoveredProductId = "";
    const isMockMode =
      !process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID === "rzp_test_mock_id";
    if (!isMockMode) {
      try {
        const account = await fetchAccount(trimmedId);
        const resolved = resolveAccountStatus(account);
        remoteStatus = resolved.mappedStatus;
        rawAccountStatus = resolved.rawStatus;
        activationStatus = resolved.activationStatus;
        discoveredProductId = resolved.productId;
        console.log(
          `[patch-razorpay-account] Fetched ${trimmedId}: status=${rawAccountStatus}, activation_status=${activationStatus || "n/a"}, product=${discoveredProductId || "n/a"}`
        );
      } catch (fetchErr) {
        if (fetchErr?.statusCode === 404) {
          return res.status(404).json({
            message: `Razorpay account ${trimmedId} was not found. Please check the account ID and API mode (test/live).`,
          });
        }
        console.warn(`[patch-razorpay-account] Could not fetch ${trimmedId}:`, fetchErr?.message || fetchErr);
      }

      const productIdToCheck = discoveredProductId || seller.razorpayProductId;
      if (productIdToCheck) {
        try {
          const product = await fetchRouteProduct(trimmedId, productIdToCheck);
          const prodActivation = String(product?.activation_status || product?.status || "").toLowerCase();
          if (prodActivation) activationStatus = prodActivation;
          if (prodActivation === "activated") remoteStatus = "active";
          else if (prodActivation === "suspended") remoteStatus = "suspended";
        } catch (prodErr) {
          console.warn(`[patch-razorpay-account] Could not fetch product ${productIdToCheck}:`, prodErr?.message || prodErr);
        }
      }

      try {
        const stakeholdersRes = await fetchStakeholders(trimmedId);
        const firstStakeholder = stakeholdersRes?.items?.[0];
        if (firstStakeholder?.id) {
          discoveredStakeholderId = firstStakeholder.id;
        }
      } catch (stakeholderErr) {
        console.warn(`[patch-razorpay-account] Could not fetch stakeholders for ${trimmedId}:`, stakeholderErr?.message || stakeholderErr);
      }
    }

    seller.razorpayAccountId = trimmedId;
    seller.razorpayReferenceId = seller.razorpayReferenceId || `seller_${seller._id}`;
    seller.razorpayLinkedAccountCreatedAt = seller.razorpayLinkedAccountCreatedAt || new Date();
    if (discoveredStakeholderId) {
      seller.razorpayStakeholderId = discoveredStakeholderId;
    }
    if (discoveredProductId && !seller.razorpayProductId) {
      seller.razorpayProductId = discoveredProductId;
    }
    // Reset the onboarding error so the next retry is clean
    seller.razorpayOnboardingError = "";
    seller.razorpayAccountStatus = remoteStatus;
    seller.linkedAccountOnboardingStatus =
      remoteStatus === "active" ? "linked_account_created" : "linked_account_pending";

    recordComplianceEvent(seller, "razorpay_account_manually_linked", req.adminUsername || "admin", {
      razorpayAccountId: trimmedId,
      razorpayAccountStatus: remoteStatus,
      rawAccountStatus,
      activationStatus,
      razorpayStakeholderId: discoveredStakeholderId,
      razorpayProductId: seller.razorpayProductId || "",
    });

    await seller.save();

    const refreshed = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
    const statusSummary = activationStatus
      ? `${remoteStatus} (razorpay: ${rawAccountStatus || "n/a"}, route: ${activationStatus})`
      : `${remoteStatus} (razorpay: ${rawAccountStatus || "unknown"})`;
    return res.json({
      message: `Razorpay account ${trimmedId} linked — status: ${statusSummary}. Click "Approve store" to finish Route onboarding and enable payouts.`,
      seller: toAdminSellerView(refreshed),
    });
  } catch (error) {
    console.error("[patch-razorpay-account]", error);
    return res.status(500).json({ message: "Unable to link Razorpay account.", detail: error.message });
  }
});

// ─── GET /complimentary-offers — List all sellers with partner offers ────────
router.get("/complimentary-offers", adminAuth, async (req, res) => {
  try {
    const status = String(req.query.status || "all").trim();
    const search = String(req.query.search || "").trim();

    const query = { complimentaryOfferActive: true };

    if (status && status !== "all") {
      query["complimentaryOfferDetails.status"] = status;
    }

    if (search) {
      query.$or = [
        { businessName: { $regex: search, $options: "i" } },
        { slug: { $regex: search, $options: "i" } },
        { "complimentaryOfferDetails.socialHandle": { $regex: search, $options: "i" } },
      ];
    }

    const sellers = await Seller.find(query)
      .select(ADMIN_SELLER_OMIT)
      .sort({ "complimentaryOfferDetails.updatedAt": -1, createdAt: -1 });

    return res.json({
      offers: sellers.map((s) => toAdminSellerView(s)),
      total: sellers.length,
    });
  } catch (error) {
    console.error("[GET /complimentary-offers]", error);
    return res.status(500).json({ message: "Unable to fetch partner spotlight offers", error: error.message });
  }
});

// ─── PATCH /complimentary-offers/:sellerId — Update offer fulfillment details ──
router.patch("/complimentary-offers/:sellerId", adminAuth, async (req, res) => {
  try {
    const seller = await Seller.findById(req.params.sellerId);
    if (!seller) {
      return res.status(404).json({ message: "Seller not found." });
    }

    const {
      status,
      reel1Url,
      reel2Url,
      metaAdCampaignId,
      metaAdSpend,
      metaAdNotes,
      additionalNotes,
    } = req.body;

    const currentDetails = seller.complimentaryOfferDetails || {};

    seller.complimentaryOfferDetails = {
      ...currentDetails,
      status: status || currentDetails.status || "pending_assets",
      reel1Url: reel1Url !== undefined ? String(reel1Url).trim() : (currentDetails.reel1Url || ""),
      reel2Url: reel2Url !== undefined ? String(reel2Url).trim() : (currentDetails.reel2Url || ""),
      metaAdCampaignId: metaAdCampaignId !== undefined ? String(metaAdCampaignId).trim() : (currentDetails.metaAdCampaignId || ""),
      metaAdSpend: metaAdSpend !== undefined ? Number(metaAdSpend) : (currentDetails.metaAdSpend || 500),
      metaAdNotes: metaAdNotes !== undefined ? String(metaAdNotes).trim() : (currentDetails.metaAdNotes || ""),
      additionalNotes: additionalNotes !== undefined ? String(additionalNotes).trim() : (currentDetails.additionalNotes || ""),
      updatedAt: new Date(),
    };

    await seller.save();

    const refreshed = await Seller.findById(seller._id).select(ADMIN_SELLER_OMIT);
    return res.json({
      message: "Partner Spotlight Offer details updated successfully",
      seller: toAdminSellerView(refreshed),
    });
  } catch (error) {
    console.error("[PATCH /complimentary-offers/:sellerId]", error);
    return res.status(500).json({ message: "Unable to update offer details", error: error.message });
  }
});

module.exports = router;


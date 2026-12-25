const assert = require("assert");
const { encrypt } = require("../src/utils/encryption");
const {
  applyRouteProductWebhookToSeller,
  buildLinkedAccountPayload,
  buildStakeholderPayload,
  collectAddressIssues,
  getSellerBankDetails,
  normalizeBusinessType,
  parseAddressParts,
  resolveAccountStatus,
} = require("../src/utils/razorpayLinkedAccount");

function run() {
  // 1. Standard 7-part address
  const std = parseAddressParts(
    "12 MG Road, Phase 2, Near Metro, Bengaluru, Karnataka, India, 560038"
  );
  assert.strictEqual(std.street1, "12 MG Road");
  assert.strictEqual(std.street2, "Phase 2, Near Metro");
  assert.strictEqual(std.fullStreet, "12 MG Road, Phase 2, Near Metro");
  assert.strictEqual(std.city, "Bengaluru");
  assert.strictEqual(std.state, "Karnataka");
  assert.strictEqual(std.country, "IN");
  assert.strictEqual(std.postal_code, "560038");

  // 2. Omitted optional line2/landmark (5 parts)
  const shortAddr = parseAddressParts("45 Brigade Road, Bengaluru, KA, India, 560001");
  assert.strictEqual(shortAddr.street1, "45 Brigade Road");
  assert.strictEqual(shortAddr.city, "Bengaluru");
  assert.strictEqual(shortAddr.state, "Karnataka");
  assert.strictEqual(shortAddr.country, "IN");
  assert.strictEqual(shortAddr.postal_code, "560001");

  // 3. Commas inside line1 + building number containing 6 digits
  const commaAddr = parseAddressParts(
    "Plot 123456, 4th Cross, Indiranagar, Near Park, Bengaluru, Karnataka, India, 560038"
  );
  assert.strictEqual(commaAddr.city, "Bengaluru");
  assert.strictEqual(commaAddr.state, "Karnataka");
  assert.strictEqual(commaAddr.country, "IN");
  assert.strictEqual(commaAddr.postal_code, "560038");
  assert.ok(commaAddr.street1.includes("Plot 123456"));
  assert.ok(commaAddr.fullStreet.includes("Indiranagar"));

  // 4. Legacy 7-part format (pincode before landmark)
  const legacy = parseAddressParts(
    "12 MG Road, Phase 2, Bengaluru, Karnataka, India, 560038, Near Metro"
  );
  assert.strictEqual(legacy.city, "Bengaluru");
  assert.strictEqual(legacy.state, "Karnataka");
  assert.strictEqual(legacy.country, "IN");
  assert.strictEqual(legacy.postal_code, "560038");
  assert.ok(legacy.fullStreet.includes("Near Metro"));

  // 5. Over-long street lines capped at Razorpay's 100-char limit for registered address
  const longLine = "A".repeat(70) + " " + "B".repeat(70);
  const longAddr = parseAddressParts(
    `${longLine}, Near Landmark, Bengaluru, Karnataka, India, 560038`
  );
  assert.ok(longAddr.street1.length > 0 && longAddr.street1.length <= 100);
  assert.ok(longAddr.street2.length > 0 && longAddr.street2.length <= 100);
  assert.ok(longAddr.fullStreet.length <= 255);

  // 6. collectAddressIssues checks IN 6-digit pincode
  assert.deepStrictEqual(
    collectAddressIssues("12 MG Road, Bengaluru, Karnataka, India, 560038"),
    []
  );
  assert.ok(
    collectAddressIssues("12 MG Road, Bengaluru, Karnataka, India, 5600").includes(
      "businessAddressPincode"
    )
  );

  // 7. Business type normalization
  assert.strictEqual(normalizeBusinessType("company"), "private_limited");
  assert.strictEqual(normalizeBusinessType("private_limited"), "private_limited");
  assert.strictEqual(normalizeBusinessType("proprietorship"), "proprietorship");
  assert.strictEqual(normalizeBusinessType("unknown_type"), "individual");

  // 8. Individual seller payload: personal PAN goes ONLY to stakeholder, no empty legal_info
  const individualSeller = {
    _id: "6b2e7dcd9e94917801c51f78",
    businessName: "Swaad Sadan",
    businessEmail: "SwaadSadanHome@Gmail.com",
    phone: "+91 9036997096",
    businessCategory: "Bakery & Homemade Food",
    businessAddress: "Shop 1, Bengaluru, Karnataka, India, 560038",
    panHolderName: "Wisdom Owner",
    pan: "ABC****34F",
    panVerificationStatus: "verified",
    kycDetailsEncrypted: {
      pan: encrypt("ABCPD1234F"),
      gst: "",
      businessType: "individual",
      bankAccountName: encrypt("Wisdom Owner"),
      bankAccountNumber: encrypt("123456789012"),
      bankIfsc: "HDFC0000123",
    },
  };

  const indAccount = buildLinkedAccountPayload(individualSeller);
  assert.strictEqual(indAccount.business_type, "individual");
  assert.strictEqual(indAccount.email, "swaadsadanhome@gmail.com");
  assert.strictEqual(indAccount.phone, "9036997096");
  assert.strictEqual(indAccount.legal_info, undefined);
  assert.strictEqual("fullStreet" in indAccount.profile.addresses.registered, false);
  assert.strictEqual(indAccount.profile.addresses.registered.country, "IN");
  assert.strictEqual(indAccount.profile.addresses.registered.postal_code, "560038");

  const indStakeholder = buildStakeholderPayload(individualSeller);
  assert.strictEqual(indStakeholder.kyc.pan, "ABCPD1234F");
  assert.ok(indStakeholder.addresses.residential.street.length >= 10);
  assert.ok(indStakeholder.addresses.residential.street.length <= 255);
  assert.deepStrictEqual(indStakeholder.relationship, { executive: true });

  // 9. No duplicated street segments in stakeholder residential address
  const dupCheckSeller = {
    ...individualSeller,
    businessAddress: "12 MG Road, Phase 2, Near Park, Bengaluru, Karnataka, India, 560038",
  };
  const dupStakeholder = buildStakeholderPayload(dupCheckSeller);
  assert.strictEqual(
    dupStakeholder.addresses.residential.street,
    "12 MG Road, Phase 2, Near Park"
  );

  // 10. Company seller: legacy "company" mapped to "private_limited", entity PAN placed in legal_info.pan
  const companySeller = {
    ...individualSeller,
    kycDetailsEncrypted: {
      ...individualSeller.kycDetailsEncrypted,
      pan: encrypt("ABCCD1234F"),
      gst: encrypt(" 29abcde1234f1z5 "),
      businessType: "company",
    },
  };
  const compAccount = buildLinkedAccountPayload(companySeller);
  assert.strictEqual(compAccount.business_type, "private_limited");
  assert.strictEqual(compAccount.legal_info.pan, "ABCCD1234F");
  assert.strictEqual(compAccount.legal_info.gst, "29ABCDE1234F1Z5");
  const compStakeholder = buildStakeholderPayload(companySeller);
  assert.deepStrictEqual(compStakeholder.relationship, { director: true, executive: true });

  // 11. Masked bank details are rejected
  const maskedBank = getSellerBankDetails({
    businessName: "Test",
    bankAccountName: "****ner",
    bankAccountNumber: "********9012",
    bankIfsc: "HDFC0000123",
  });
  assert.strictEqual(maskedBank.bankAccountNumber, "");

  // 12. resolveAccountStatus handles Razorpay v2 root "created" vs product "activated"
  assert.deepStrictEqual(resolveAccountStatus({ status: "created" }), {
    mappedStatus: "pending",
    rawStatus: "created",
    activationStatus: "",
    productId: "",
  });
  assert.deepStrictEqual(
    resolveAccountStatus({
      status: "created",
      products: [{ id: "acc_prd_123", product_name: "route", activation_status: "activated" }],
    }),
    {
      mappedStatus: "active",
      rawStatus: "created",
      activationStatus: "activated",
      productId: "acc_prd_123",
    }
  );
  assert.strictEqual(resolveAccountStatus({ status: "activated" }).mappedStatus, "active");
  assert.strictEqual(resolveAccountStatus({ status: "suspended" }).mappedStatus, "suspended");

  // 13. product.route.activated webhook updates product ID, account status, payout & onboarding status
  const webhookSeller = {
    razorpayAccountId: "acc_UGDOj4VMTHy8j2",
    razorpayProductId: "",
    razorpayAccountStatus: "pending",
    payoutStatus: "blocked",
    linkedAccountOnboardingStatus: "linked_account_pending",
    razorpayOnboardingError: "old error",
  };
  applyRouteProductWebhookToSeller(webhookSeller, {
    id: "acc_prd_999",
    account_id: "acc_UGDOj4VMTHy8j2",
    activation_status: "activated",
  });
  assert.strictEqual(webhookSeller.razorpayProductId, "acc_prd_999");
  assert.strictEqual(webhookSeller.razorpayAccountStatus, "active");
  assert.strictEqual(webhookSeller.payoutStatus, "enabled");
  assert.strictEqual(webhookSeller.linkedAccountOnboardingStatus, "payout_enabled");
  assert.strictEqual(webhookSeller.razorpayOnboardingError, "");

  console.log("All razorpay_linked_account tests passed.");
}

run();

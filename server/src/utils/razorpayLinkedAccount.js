const https = require("https");
const { decrypt } = require("./encryption");
const {
  collectKycIssues,
  getPanCompliance,
  isValidPan,
  recordComplianceEvent,
} = require("./kycCompliance");

const isMockMode =
  !process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID === "rzp_test_mock_id";

const LINKED_ACCOUNT_ONBOARDING = {
  NOT_STARTED: "not_started",
  KYC_INCOMPLETE: "kyc_incomplete",
  PENDING_APPROVAL: "pending_approval",
  LINKED_ACCOUNT_PENDING: "linked_account_pending",
  LINKED_ACCOUNT_CREATED: "linked_account_created",
  LINKED_ACCOUNT_FAILED: "linked_account_failed",
  PAYOUT_ENABLED: "payout_enabled",
};

const RAZORPAY_CATEGORY_MAP = {
  food: "food_and_beverage",
  grocery: "grocery",
  fashion: "fashion_and_lifestyle",
  electronics: "electronics_and_furniture",
  health: "healthcare",
  beauty: "healthcare",
  home: "ecommerce",
  services: "services",
  ecommerce: "ecommerce",
};

const RAZORPAY_SUBCATEGORY_MAP = {
  food_and_beverage: "food_ordering",
  grocery: "grocery",
  fashion_and_lifestyle: "fashion_and_lifestyle",
  electronics_and_furniture: "electronics_and_furniture",
  healthcare: "clinic",
  ecommerce: "ecommerce_marketplace",
  services: "professional_services",
  personal_care: "health_and_beauty",
  home_and_furniture: "ecommerce_marketplace",
};

const INDIA_STATE_NAMES = {
  andamanandnicobarislands: "Andaman and Nicobar Islands",
  andhrapradesh: "Andhra Pradesh",
  arunachalpradesh: "Arunachal Pradesh",
  assam: "Assam",
  bihar: "Bihar",
  chandigarh: "Chandigarh",
  chhattisgarh: "Chhattisgarh",
  dadraandnagarhavelianddamananddiu: "Dadra and Nagar Haveli and Daman and Diu",
  delhi: "Delhi",
  goa: "Goa",
  gujarat: "Gujarat",
  haryana: "Haryana",
  himachalpradesh: "Himachal Pradesh",
  jammuandkashmir: "Jammu and Kashmir",
  jharkhand: "Jharkhand",
  karnataka: "Karnataka",
  kerala: "Kerala",
  ladakh: "Ladakh",
  lakshadweep: "Lakshadweep",
  madhyapradesh: "Madhya Pradesh",
  maharashtra: "Maharashtra",
  manipur: "Manipur",
  meghalaya: "Meghalaya",
  mizoram: "Mizoram",
  nagaland: "Nagaland",
  odisha: "Odisha",
  puducherry: "Puducherry",
  punjab: "Punjab",
  rajasthan: "Rajasthan",
  sikkim: "Sikkim",
  tamilnadu: "Tamil Nadu",
  telangana: "Telangana",
  tripura: "Tripura",
  uttarpradesh: "Uttar Pradesh",
  uttarakhand: "Uttarakhand",
  westbengal: "West Bengal",
};

const INDIA_STATE_CODES = {
  AN: "Andaman and Nicobar Islands",
  AP: "Andhra Pradesh",
  AR: "Arunachal Pradesh",
  AS: "Assam",
  BR: "Bihar",
  CH: "Chandigarh",
  CT: "Chhattisgarh",
  CG: "Chhattisgarh",
  DD: "Dadra and Nagar Haveli and Daman and Diu",
  DL: "Delhi",
  GA: "Goa",
  GJ: "Gujarat",
  HR: "Haryana",
  HP: "Himachal Pradesh",
  JK: "Jammu and Kashmir",
  JH: "Jharkhand",
  KA: "Karnataka",
  KL: "Kerala",
  LA: "Ladakh",
  LD: "Lakshadweep",
  MP: "Madhya Pradesh",
  MH: "Maharashtra",
  MN: "Manipur",
  ML: "Meghalaya",
  MZ: "Mizoram",
  NL: "Nagaland",
  OR: "Odisha",
  OD: "Odisha",
  PY: "Puducherry",
  PB: "Punjab",
  RJ: "Rajasthan",
  SK: "Sikkim",
  TN: "Tamil Nadu",
  TS: "Telangana",
  TG: "Telangana",
  TR: "Tripura",
  UP: "Uttar Pradesh",
  UT: "Uttarakhand",
  UK: "Uttarakhand",
  WB: "West Bengal",
};

function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function normalizeAddressToken(value) {
  return String(value || "").toLowerCase().replace(/[^a-z]/g, "");
}

function normalizeIndiaStateName(value) {
  const state = String(value || "").trim();
  if (!state) return "";

  const codeMatch = INDIA_STATE_CODES[state.toUpperCase()];
  if (codeMatch) return codeMatch;

  return INDIA_STATE_NAMES[normalizeAddressToken(state)] || state;
}

function isKnownIndiaState(value) {
  const state = String(value || "").trim();
  if (!state) return false;
  return Boolean(INDIA_STATE_CODES[state.toUpperCase()] || INDIA_STATE_NAMES[normalizeAddressToken(state)]);
}

function isIndiaCountry(value) {
  return ["in", "ind", "india"].includes(normalizeAddressToken(value));
}

function normalizeCountryCode(value) {
  const country = String(value || "").trim();
  if (!country) return "";

  if (isIndiaCountry(country)) return "IN";

  return country.toUpperCase().slice(0, 2);
}

function detectCity(parts, stateIndex, countryIndex, postalIndex) {
  const candidates = parts
    .map((part, index) => ({ part, index }))
    .filter(({ part, index }) => {
      if (!part || index === stateIndex || index === countryIndex || index === postalIndex) return false;
      if (/^\d{4,10}$/.test(part)) return false;
      if (isKnownIndiaState(part) || isIndiaCountry(part)) return false;
      return true;
    });

  return candidates[candidates.length - 1]?.part || "";
}

const VALID_RAZORPAY_BUSINESS_TYPES = new Set([
  "individual",
  "proprietorship",
  "partnership",
  "private_limited",
  "public_limited",
  "llp",
  "trust",
  "society",
  "ngo",
  "educational_institutes",
  "not_yet_registered",
  "other",
]);

const ENTITY_BUSINESS_TYPES = new Set([
  "partnership",
  "private_limited",
  "public_limited",
  "llp",
  "trust",
  "society",
  "ngo",
  "educational_institutes",
]);

const DIRECTOR_BUSINESS_TYPES = new Set([
  "private_limited",
  "public_limited",
  "llp",
]);

function normalizeBusinessType(value) {
  const normalized = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!normalized) return "individual";
  if (normalized === "company" || normalized === "pvt_ltd" || normalized === "private") {
    return "private_limited";
  }
  if (normalized === "public" || normalized === "public_ltd") {
    return "public_limited";
  }
  if (normalized === "sole_proprietorship" || normalized === "sole_proprietor") {
    return "proprietorship";
  }
  return VALID_RAZORPAY_BUSINESS_TYPES.has(normalized) ? normalized : "individual";
}

function splitStreetLines(streetParts, fallback = "") {
  const cleanParts = (streetParts || [])
    .map((part) => String(part || "").trim())
    .filter(Boolean);
  const fullStreet = cleanParts.join(", ").trim() || String(fallback || "").trim() || "Business Address";

  if (cleanParts.length === 0) {
    const truncated = fullStreet.slice(0, 100).trim();
    const rest = fullStreet.slice(100, 200).trim();
    return {
      street1: truncated,
      street2: rest || truncated,
      fullStreet: fullStreet.slice(0, 255),
    };
  }

  let street1 = "";
  let idx = 0;
  while (idx < cleanParts.length) {
    const next = street1 ? `${street1}, ${cleanParts[idx]}` : cleanParts[idx];
    if (next.length <= 100) {
      street1 = next;
      idx += 1;
    } else {
      break;
    }
  }

  // If the very first segment alone exceeds 100 chars, split at a word boundary
  if (!street1) {
    const first = cleanParts[0];
    let splitAt = first.lastIndexOf(" ", 100);
    if (splitAt < 40) splitAt = 100;
    street1 = first.slice(0, splitAt).trim();
    const remainder = [first.slice(splitAt).trim(), ...cleanParts.slice(1)]
      .filter(Boolean)
      .join(", ");
    return {
      street1,
      street2: remainder.slice(0, 100).trim() || street1,
      fullStreet: fullStreet.slice(0, 255),
    };
  }

  const remainingParts = cleanParts.slice(idx);
  const street2 = remainingParts.length > 0
    ? remainingParts.join(", ").slice(0, 100).trim()
    : street1;

  // If streetParts had 2+ lines that both fit inside 100 chars together,
  // prefer placing line1 in street1 and line2(+landmark) in street2 cleanly.
  if (remainingParts.length === 0 && cleanParts.length >= 2) {
    const firstLine = cleanParts[0].slice(0, 100).trim();
    const restLines = cleanParts.slice(1).join(", ").slice(0, 100).trim();
    return {
      street1: firstLine,
      street2: restLines || firstLine,
      fullStreet: fullStreet.slice(0, 255),
    };
  }

  return {
    street1,
    street2,
    fullStreet: fullStreet.slice(0, 255),
  };
}

function parseAddressParts(businessAddress) {
  const address = String(businessAddress || "").trim();
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return {
      street1: "",
      street2: "",
      fullStreet: "",
      city: "",
      state: "",
      postal_code: "",
      country: "",
    };
  }

  const pincodePattern = /^\d{4,10}$/;

  // Legacy 7-part format: line1, line2, city, state, country, pincode, landmark
  const isLegacyPincodeBeforeLandmark =
    parts.length === 7 &&
    pincodePattern.test(parts[5] || "") &&
    !pincodePattern.test(parts[6] || "");

  if (isLegacyPincodeBeforeLandmark) {
    const street = splitStreetLines([parts[0], parts[1], parts[6]], address);
    return {
      ...street,
      city: parts[2].slice(0, 100),
      state: normalizeIndiaStateName(parts[3]).slice(0, 100),
      postal_code: parts[5].replace(/\D/g, ""),
      country: normalizeCountryCode(parts[4]),
    };
  }

  // Current formatAddress() order (empty optional parts omitted):
  // [line1, line2?, landmark?, city, state, country, pincode]
  // Anchor from the end so commas inside street lines or omitted line2/landmark
  // never shift city, state, country, or pincode.
  if (parts.length >= 4 && pincodePattern.test(parts[parts.length - 1] || "")) {
    const postal_code = parts[parts.length - 1].replace(/\D/g, "");
    const country = normalizeCountryCode(parts[parts.length - 2]);
    const state = normalizeIndiaStateName(parts[parts.length - 3]).slice(0, 100);
    const city = String(parts[parts.length - 4] || "").slice(0, 100);
    const streetParts = parts.slice(0, parts.length - 4);
    const street = splitStreetLines(streetParts, address);

    return {
      ...street,
      city,
      state,
      postal_code,
      country,
    };
  }

  // Heuristic fallback for free-form addresses
  const pinMatches = address.match(/\b(\d{6})\b/g);
  const postalCode = pinMatches ? pinMatches[pinMatches.length - 1] : "";
  const stateIndex = parts.findIndex((part) => isKnownIndiaState(part));
  const countryIndex = parts.findIndex((part) => isIndiaCountry(part));
  const postalIndex = parts.findIndex((part) => pincodePattern.test(part));

  if (stateIndex >= 0 || countryIndex >= 0) {
    const state = stateIndex >= 0 ? parts[stateIndex] : "";
    const country = countryIndex >= 0 ? parts[countryIndex] : "";
    const cityIndex = (() => {
      const candidates = parts
        .map((part, index) => ({ part, index }))
        .filter(({ part, index }) => {
          if (!part || index === stateIndex || index === countryIndex || index === postalIndex) return false;
          if (pincodePattern.test(part)) return false;
          if (isKnownIndiaState(part) || isIndiaCountry(part)) return false;
          return true;
        });
      return candidates[candidates.length - 1]?.index ?? -1;
    })();
    const city = cityIndex >= 0 ? parts[cityIndex] : "";
    const streetParts = parts.filter((_part, index) => (
      index !== stateIndex &&
      index !== countryIndex &&
      index !== postalIndex &&
      index !== cityIndex
    ));
    const street = splitStreetLines(streetParts, address);

    return {
      ...street,
      city: city.slice(0, 100),
      state: normalizeIndiaStateName(state).slice(0, 100),
      postal_code: postalCode,
      country: normalizeCountryCode(country),
    };
  }

  const street = splitStreetLines([address], address);
  return {
    ...street,
    city: "",
    state: "",
    postal_code: postalCode,
    country: "",
  };
}

function collectAddressIssues(businessAddress) {
  if (!String(businessAddress || "").trim()) {
    return ["businessAddress"];
  }

  const address = parseAddressParts(businessAddress);
  const issues = [];

  if (!String(address.street1 || "").trim()) issues.push("businessAddress");
  if (!String(address.city || "").trim()) issues.push("businessAddressCity");
  if (!String(address.state || "").trim() || String(address.state).trim().length < 2) {
    issues.push("businessAddressState");
  }
  if (!String(address.country || "").trim()) issues.push("businessAddressCountry");
  const postalCode = String(address.postal_code || "").trim();
  if (!postalCode || (address.country === "IN" && !/^\d{6}$/.test(postalCode))) {
    issues.push("businessAddressPincode");
  }

  return issues;
}

function mapBusinessCategory(category) {
  const key = String(category || "ecommerce").trim().toLowerCase();
  const mappedCategory = RAZORPAY_CATEGORY_MAP[key] || "ecommerce";
  const mappedSubcategory = RAZORPAY_SUBCATEGORY_MAP[mappedCategory] || "ecommerce_marketplace";
  return { category: mappedCategory, subcategory: mappedSubcategory };
}

function mapRazorpayAccountStatus(accountStatus) {
  const normalized = String(accountStatus || "").toLowerCase();
  if (normalized === "activated" || normalized === "active") return "active";
  if (normalized === "suspended") return "suspended";
  if (normalized === "created" || normalized === "pending") return "pending";
  return "pending";
}

function isMissingRazorpayRouteError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 || message.includes("no route matched");
}

function syncLinkedAccountOnboardingStatus(seller) {
  if (!seller) return;

  if (seller.approvalStatus === "pending" || seller.approvalStatus === "draft") {
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.PENDING_APPROVAL;
    return;
  }

  if (collectLinkedAccountBlockers(seller).length > 0) {
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.KYC_INCOMPLETE;
    return;
  }

  if (seller.payoutStatus === "enabled" && seller.razorpayAccountStatus === "active") {
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.PAYOUT_ENABLED;
    return;
  }

  if (seller.linkedAccountOnboardingStatus === LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_FAILED) {
    return;
  }

  if (seller.razorpayAccountId) {
    seller.linkedAccountOnboardingStatus =
      seller.razorpayAccountStatus === "active"
        ? LINKED_ACCOUNT_ONBOARDING.PAYOUT_ENABLED
        : LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_CREATED;
    return;
  }

  if (seller.approvalStatus === "approved") {
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_PENDING;
    return;
  }

  seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.NOT_STARTED;
}

function collectLinkedAccountBlockers(seller) {
  const issues = collectKycIssues(seller, {
    requireVerifiedPan: true,
    requireVerifiedKyc: true,
    requireBank: true,
    requireDocuments: true,
  });

  if (!String(seller?.businessName || "").trim()) issues.push("businessName");
  if (!String(seller?.businessEmail || "").trim()) issues.push("businessEmail");
  if (!String(seller?.phone || "").trim()) issues.push("phone");
  issues.push(...collectAddressIssues(seller?.businessAddress));

  const pan = getPanCompliance(seller);
  if (!pan.isPanFormatValid) issues.push("panFormat");

  return [...new Set(issues)];
}

function getSellerBankDetails(seller) {
  const rawName = decrypt(
    seller.kycDetailsEncrypted?.bankAccountName || seller.bankAccountName || ""
  );
  const rawNumber = decrypt(
    seller.kycDetailsEncrypted?.bankAccountNumber || seller.bankAccountNumber || ""
  );
  const bankAccountName = String(rawName || "").trim();
  const bankAccountNumber = String(rawNumber || "").replace(/\s+/g, "");
  const bankIfsc = String(seller.kycDetailsEncrypted?.bankIfsc || seller.bankIfsc || "")
    .trim()
    .toUpperCase();
  const bankName = String(seller.kycDetailsEncrypted?.bankName || seller.bankName || "").trim();

  return {
    bankAccountName:
      (bankAccountName && !bankAccountName.includes("*") ? bankAccountName : "") ||
      String(seller.panHolderName || seller.businessName || "").trim(),
    bankAccountNumber: bankAccountNumber && !bankAccountNumber.includes("*") ? bankAccountNumber : "",
    bankIfsc,
    bankName,
  };
}

function buildLinkedAccountPayload(seller) {
  const businessType = normalizeBusinessType(seller.kycDetailsEncrypted?.businessType);
  const { category, subcategory } = mapBusinessCategory(
    seller.kycDetailsEncrypted?.businessCategory || seller.businessCategory
  );
  const parsedAddress = parseAddressParts(seller.businessAddress);
  const registeredAddress = {
    street1: parsedAddress.street1,
    street2: parsedAddress.street2,
    city: parsedAddress.city,
    state: parsedAddress.state,
    postal_code: parsedAddress.postal_code,
    country: parsedAddress.country,
  };

  const payload = {
    email: String(seller.businessEmail).trim().toLowerCase(),
    phone: normalizePhone(seller.phone),
    type: "route",
    legal_business_name: String(seller.businessName).trim().slice(0, 200),
    customer_facing_business_name: String(seller.businessName).trim().slice(0, 255),
    business_type: businessType,
    contact_name: String(seller.panHolderName || seller.businessName).trim().slice(0, 200),
    profile: {
      category,
      subcategory,
      addresses: {
        registered: registeredAddress,
      },
    },
  };

  if (process.env.RAZORPAY_USE_ACCOUNT_REFERENCE_ID === "true") {
    payload.reference_id = seller.razorpayReferenceId || `seller_${seller._id}`;
  }

  const legalInfo = {};
  const pan = getPanCompliance(seller).pan;
  // Personal PAN (4th char 'P') belongs in stakeholder.kyc.pan; entity PAN
  // (e.g. 'C' company, 'F' firm/LLP/partnership) belongs in legal_info.pan.
  if (pan && isValidPan(pan) && ENTITY_BUSINESS_TYPES.has(businessType) && pan[3] !== "P") {
    legalInfo.pan = pan;
  }

  const gst = String(decrypt(seller.kycDetailsEncrypted?.gst || "") || "")
    .trim()
    .toUpperCase();
  if (gst && !gst.includes("*")) {
    legalInfo.gst = gst;
  }

  if (Object.keys(legalInfo).length > 0) {
    payload.legal_info = legalInfo;
  }

  return payload;
}

function buildStakeholderPayload(seller) {
  const businessType = normalizeBusinessType(seller.kycDetailsEncrypted?.businessType);
  const pan = getPanCompliance(seller).pan;
  const parsedAddress = parseAddressParts(seller.businessAddress);

  // Stakeholder API expects a single `street` field (min 10, max 255 chars).
  // Use fullStreet directly to avoid duplicating street1/street2 segments.
  let street = String(parsedAddress.fullStreet || parsedAddress.street1 || "").trim();
  if (street.length < 10) {
    street = [street, parsedAddress.city, parsedAddress.state].filter(Boolean).join(", ").trim();
  }
  if (!street) {
    street = "Business Address";
  }

  const residentialAddress = {
    street: street.slice(0, 255),
    city: parsedAddress.city,
    state: parsedAddress.state,
    postal_code: parsedAddress.postal_code,
    country: parsedAddress.country,
  };

  const payload = {
    name: String(seller.panHolderName || seller.businessName).trim().slice(0, 255),
    email: String(seller.businessEmail).trim().toLowerCase(),
    percentage_ownership: 100,
    relationship: DIRECTOR_BUSINESS_TYPES.has(businessType)
      ? { director: true, executive: true }
      : { executive: true },
    phone: {
      primary: normalizePhone(seller.phone),
    },
    addresses: {
      residential: residentialAddress,
    },
  };

  if (pan && isValidPan(pan)) {
    payload.kyc = { pan };
  }

  return payload;
}

function razorpayApiRequest(method, path, body) {
  if (isMockMode) {
    return Promise.reject(new Error("MOCK_MODE"));
  }

  const payload = body ? JSON.stringify(body) : "";
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: "api.razorpay.com",
        path,
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization:
            "Basic " +
            Buffer.from(
              `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
            ).toString("base64"),
          ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => {
          let parsed = {};
          try {
            parsed = data ? JSON.parse(data) : {};
          } catch (_error) {
            parsed = { raw: data };
          }

          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
            return;
          }

          const message =
            parsed?.error?.description ||
            parsed?.error?.reason ||
            parsed?.message ||
            `Razorpay API ${res.statusCode}`;
          const error = new Error(message);
          error.statusCode = res.statusCode;
          error.method = method;
          error.path = path;
          error.razorpay = parsed;
          reject(error);
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function mockProvisionLinkedAccount(seller) {
  const accountId = seller.razorpayAccountId || `acc_${seller._id.toString().slice(-8)}`;
  const stakeholderId = seller.razorpayStakeholderId || `sth_${seller._id.toString().slice(-8)}`;
  const productId = seller.razorpayProductId || `pdt_${seller._id.toString().slice(-8)}`;

  return {
    accountId,
    stakeholderId,
    productId,
    accountStatus: "activated",
    activationStatus: "activated",
    mock: true,
  };
}

async function createLinkedAccount(seller) {
  const payload = buildLinkedAccountPayload(seller);
  return razorpayApiRequest("POST", "/v2/accounts", payload);
}

async function createStakeholder(accountId, seller) {
  const payload = buildStakeholderPayload(seller);
  return razorpayApiRequest("POST", `/v2/accounts/${accountId}/stakeholders`, payload);
}

async function requestRouteProduct(accountId) {
  return razorpayApiRequest("POST", `/v2/accounts/${accountId}/products`, {
    product_name: "route",
    tnc_accepted: true,
  });
}

async function updateRouteProductWithBank(accountId, productId, bankDetails) {
  return razorpayApiRequest("PATCH", `/v2/accounts/${accountId}/products/${productId}`, {
    settlements: {
      account_number: bankDetails.bankAccountNumber,
      ifsc_code: bankDetails.bankIfsc,
      beneficiary_name: bankDetails.bankAccountName,
    },
    tnc_accepted: true,
  });
}

async function fetchAccount(accountId) {
  return razorpayApiRequest("GET", `/v2/accounts/${accountId}`);
}

async function fetchRouteProduct(accountId, productId) {
  return razorpayApiRequest("GET", `/v2/accounts/${accountId}/products/${productId}`);
}

function resolveAccountStatus(account) {
  const rootStatus = String(account?.status || "").toLowerCase();
  const rootActivationStatus = String(account?.activation_status || "").toLowerCase();
  const routeProduct = Array.isArray(account?.products)
    ? account.products.find((p) => String(p?.product_name || "").toLowerCase() === "route")
    : null;
  const productId = routeProduct?.id || "";
  const productActivationStatus = String(
    routeProduct?.activation_status || routeProduct?.status || ""
  ).toLowerCase();

  let mappedStatus = "pending";
  if (
    rootStatus === "suspended" ||
    rootActivationStatus === "suspended" ||
    productActivationStatus === "suspended"
  ) {
    mappedStatus = "suspended";
  } else if (
    rootStatus === "activated" ||
    rootStatus === "active" ||
    rootActivationStatus === "activated" ||
    productActivationStatus === "activated"
  ) {
    mappedStatus = "active";
  }

  return {
    mappedStatus,
    rawStatus: rootStatus || "unknown",
    activationStatus: productActivationStatus || rootActivationStatus || "",
    productId,
  };
}

async function fetchStakeholders(accountId) {
  return razorpayApiRequest("GET", `/v2/accounts/${accountId}/stakeholders`);
}

function isProductAlreadyRequestedError(error) {
  return /product.*already\s*(requested|exists|configured|active|activated)/i.test(
    String(error?.message || "")
  );
}

function extractProductIdFromError(errorMessage) {
  const match = String(errorMessage || "").match(/(acc_prd_[A-Za-z0-9]+)/);
  return match ? match[1] : null;
}

/**
 * Returns true if the Razorpay error indicates the email is already
 * tied to an existing linked account.
 */
function isEmailAlreadyExistsError(error) {
  return /merchant email already exists/i.test(String(error?.message || ""));
}

/**
 * Extracts the existing account identifier that Razorpay embeds in the
 * "Merchant email already exists for account - <id>" error message.
 */
function extractAccountIdFromError(errorMessage) {
  const match = String(errorMessage || "").match(/for account\s*[-\u2013]\s*(\S+)/i);
  return match ? match[1].replace(/[.,;]+$/, "") : null;
}

/**
 * Fetch a linked account by its reference_id.
 * Returns the first matching account or null.
 */
async function fetchAccountByReferenceId(referenceId) {
  if (!referenceId) return null;
  try {
    const result = await razorpayApiRequest(
      "GET",
      `/v2/accounts?reference_id=${encodeURIComponent(referenceId)}`
    );
    return result?.items?.[0] || null;
  } catch (_err) {
    return null;
  }
}

/**
 * Permanently delete a Razorpay linked account via the Partners Account API.
 * Endpoint: DELETE /v2/accounts/{accountId}
 * In mock mode this is a no-op so local dev is unaffected.
 * Errors are NOT thrown — callers should treat this as best-effort.
 */
async function deleteLinkedAccount(accountId) {
  if (!accountId) return;
  if (isMockMode) {
    console.log(`[deleteLinkedAccount] Mock mode — skipping delete for ${accountId}`);
    return;
  }
  return razorpayApiRequest("DELETE", `/v2/accounts/${accountId}`);
}

function applyProvisionResultToSeller(seller, result, actor = "system") {
  seller.razorpayAccountId = result.accountId;
  seller.razorpayStakeholderId = result.stakeholderId || seller.razorpayStakeholderId;
  seller.razorpayProductId = result.productId || seller.razorpayProductId;
  seller.razorpayReferenceId = seller.razorpayReferenceId || `seller_${seller._id}`;
  seller.razorpayLinkedAccountCreatedAt = seller.razorpayLinkedAccountCreatedAt || new Date();
  seller.razorpayAccountStatus = mapRazorpayAccountStatus(result.accountStatus);
  seller.razorpayOnboardingError = "";

  if (seller.razorpayAccountStatus === "active" || result.activationStatus === "activated") {
    seller.razorpayAccountStatus = "active";
    seller.payoutStatus = "enabled";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.PAYOUT_ENABLED;
  } else {
    seller.payoutStatus = "blocked";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_CREATED;
  }

  recordComplianceEvent(seller, "razorpay_linked_account_provisioned", actor, {
    razorpayAccountId: seller.razorpayAccountId,
    razorpayStakeholderId: seller.razorpayStakeholderId,
    razorpayProductId: seller.razorpayProductId,
    razorpayAccountStatus: seller.razorpayAccountStatus,
    linkedAccountOnboardingStatus: seller.linkedAccountOnboardingStatus,
    mock: Boolean(result.mock),
  });
}

function markProvisionFailure(seller, error, actor = "system") {
  seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_FAILED;
  seller.razorpayAccountStatus = seller.razorpayAccountId ? seller.razorpayAccountStatus : "uncreated";
  seller.payoutStatus = "blocked";
  const endpoint = error?.method && error?.path ? `${error.method} ${error.path}: ` : "";
  seller.razorpayOnboardingError = `${endpoint}${String(error?.message || error)}`.slice(0, 500);
  recordComplianceEvent(seller, "razorpay_linked_account_failed", actor, {
    reason: seller.razorpayOnboardingError,
    razorpayAccountId: seller.razorpayAccountId || "",
  });
}

async function provisionVendorLinkedAccount(seller, options = {}) {
  const actor = options.actor || "system";
  const force = Boolean(options.force);

  seller.razorpayReferenceId = seller.razorpayReferenceId || `seller_${seller._id}`;

  const blockers = collectLinkedAccountBlockers(seller);
  if (blockers.length > 0) {
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.KYC_INCOMPLETE;
    const error = new Error("Vendor KYC is incomplete for Razorpay linked account creation.");
    error.missingFields = blockers;
    error.statusCode = 400;
    throw error;
  }

  const pan = getPanCompliance(seller).pan;
  if (!isValidPan(pan)) {
    const error = new Error("Valid PAN is required before Razorpay linked account creation.");
    error.missingFields = ["panFormat"];
    error.statusCode = 400;
    throw error;
  }

  const bankDetails = getSellerBankDetails(seller);
  if (!bankDetails.bankAccountNumber || !bankDetails.bankIfsc || !bankDetails.bankAccountName) {
    const error = new Error("Complete bank details are required for Razorpay linked account creation.");
    error.missingFields = ["bankAccountName", "bankAccountNumber", "bankIfsc"].filter((field) => {
      if (field === "bankAccountName") return !bankDetails.bankAccountName;
      if (field === "bankAccountNumber") return !bankDetails.bankAccountNumber;
      return !bankDetails.bankIfsc;
    });
    error.statusCode = 400;
    throw error;
  }

  if (
    !force &&
    seller.razorpayAccountId &&
    seller.razorpayStakeholderId &&
    seller.razorpayProductId &&
    seller.linkedAccountOnboardingStatus !== LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_FAILED
  ) {
    syncLinkedAccountOnboardingStatus(seller);
    return {
      skipped: true,
      accountId: seller.razorpayAccountId,
      stakeholderId: seller.razorpayStakeholderId,
      productId: seller.razorpayProductId,
      accountStatus: seller.razorpayAccountStatus,
    };
  }

  seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_PENDING;
  seller.razorpayOnboardingError = "";

  try {
    if (isMockMode) {
      const mockResult = await mockProvisionLinkedAccount(seller);
      applyProvisionResultToSeller(seller, mockResult, actor);
      return { skipped: false, ...mockResult };
    }

    let accountId = seller.razorpayAccountId;
    let accountStatus = seller.razorpayAccountStatus;
    let resolvedActivationStatus = "";
    let discoveredProductId = "";

    if (!accountId) {
      try {
        const account = await createLinkedAccount(seller);
        const resolved = resolveAccountStatus(account);
        accountId = account.id;
        accountStatus = resolved.mappedStatus;
        resolvedActivationStatus = resolved.activationStatus;
        discoveredProductId = resolved.productId;
        seller.razorpayAccountId = accountId;
      } catch (createError) {
        if (!isEmailAlreadyExistsError(createError)) throw createError;

        // ── Razorpay still holds the email from the previous linked account.
        // ── Try to recover by reusing that account rather than failing.
        console.warn(
          `[provisionVendorLinkedAccount] Email already exists in Razorpay; attempting recovery. Error: ${createError.message}`
        );

        let recovered = false;

        // Strategy 1: extract the account ID embedded in the error message.
        const embeddedId = extractAccountIdFromError(createError.message);
        if (embeddedId) {
          try {
            const account = await fetchAccount(embeddedId);
            const resolved = resolveAccountStatus(account);
            accountId = account.id || embeddedId;
            accountStatus = resolved.mappedStatus;
            resolvedActivationStatus = resolved.activationStatus;
            discoveredProductId = resolved.productId;
            seller.razorpayAccountId = accountId;
            recovered = true;
            console.log(`[provisionVendorLinkedAccount] Recovered existing account ${accountId} from error message.`);
          } catch (_fetchErr) {
            // embedded id didn't resolve, fall through to strategy 2
          }
        }

        // Strategy 2: search by reference_id (if set on the seller).
        if (!recovered && seller.razorpayReferenceId) {
          const account = await fetchAccountByReferenceId(seller.razorpayReferenceId);
          if (account) {
            const resolved = resolveAccountStatus(account);
            accountId = account.id;
            accountStatus = resolved.mappedStatus;
            resolvedActivationStatus = resolved.activationStatus;
            discoveredProductId = resolved.productId;
            seller.razorpayAccountId = accountId;
            recovered = true;
            console.log(`[provisionVendorLinkedAccount] Recovered existing account ${accountId} via reference_id.`);
          }
        }

        if (!recovered) {
          const err = new Error(
            `Razorpay linked account creation failed: the seller's email is already associated with a Razorpay account (${embeddedId || "unknown"}). ` +
            `Please contact Razorpay support or manually link the existing account.`
          );
          err.statusCode = 409;
          err.razorpayOriginal = createError;
          throw err;
        }
      }
    } else {
      try {
        const account = await fetchAccount(accountId);
        const resolved = resolveAccountStatus(account);
        accountStatus = resolved.mappedStatus;
        resolvedActivationStatus = resolved.activationStatus;
        discoveredProductId = resolved.productId;
      } catch (error) {
        if (!isMissingRazorpayRouteError(error)) {
          throw error;
        }

        seller.razorpayAccountId = "";
        seller.razorpayStakeholderId = "";
        seller.razorpayProductId = "";
        seller.razorpayAccountStatus = "uncreated";
        accountId = "";

        const account = await createLinkedAccount(seller);
        const resolved = resolveAccountStatus(account);
        accountId = account.id;
        accountStatus = resolved.mappedStatus;
        resolvedActivationStatus = resolved.activationStatus;
        discoveredProductId = resolved.productId;
        seller.razorpayAccountId = accountId;
      }
    }

    if (discoveredProductId && !seller.razorpayProductId) {
      seller.razorpayProductId = discoveredProductId;
    }

    let stakeholderId = seller.razorpayStakeholderId;
    if (!stakeholderId) {
      // Check for existing stakeholder first (e.g. recovered or manually linked accounts)
      try {
        const existing = await fetchStakeholders(accountId);
        const existingItem = existing?.items?.[0];
        if (existingItem?.id) {
          stakeholderId = existingItem.id;
          seller.razorpayStakeholderId = stakeholderId;
        }
      } catch (_stakeholderFetchErr) {
        // Proceed to create stakeholder if list fetch is unavailable
      }
    }
    if (!stakeholderId) {
      const stakeholder = await createStakeholder(accountId, seller);
      stakeholderId = stakeholder.id;
      seller.razorpayStakeholderId = stakeholderId;
    }

    let productId = seller.razorpayProductId;
    let activationStatus =
      resolvedActivationStatus ||
      (mapRazorpayAccountStatus(accountStatus) === "active" ? "activated" : "requested");
    let productAlreadyActiveWithoutId = false;

    if (!productId) {
      try {
        const product = await requestRouteProduct(accountId);
        productId = product.id;
        seller.razorpayProductId = productId;
        activationStatus = product.activation_status || product.status || activationStatus;
      } catch (productError) {
        if (!isProductAlreadyRequestedError(productError)) {
          throw productError;
        }
        const extractedProductId = extractProductIdFromError(productError.message);
        if (extractedProductId) {
          productId = extractedProductId;
          seller.razorpayProductId = productId;
        } else {
          // Razorpay Route v2 root `status` only reports "created"/"suspended" even when
          // the Route product already exists (and may already be Activated in dashboard).
          // Do not block store approval when the product is already configured.
          productAlreadyActiveWithoutId = true;
          activationStatus =
            mapRazorpayAccountStatus(accountStatus) === "active" ? "activated" : activationStatus;
          console.warn(
            `[provisionVendorLinkedAccount] Route product already exists for ${accountId} without product ID returned: ${productError.message}`
          );
        }
      }
    }

    if (productId && !productAlreadyActiveWithoutId) {
      const productUpdate = await updateRouteProductWithBank(accountId, productId, bankDetails);
      activationStatus = productUpdate.activation_status || activationStatus;
    }

    const result = {
      accountId,
      stakeholderId,
      productId,
      accountStatus,
      activationStatus,
    };

    applyProvisionResultToSeller(seller, result, actor);
    return { skipped: false, ...result };
  } catch (error) {
    if (error.message === "MOCK_MODE") {
      const mockResult = await mockProvisionLinkedAccount(seller);
      applyProvisionResultToSeller(seller, mockResult, actor);
      return { skipped: false, ...mockResult };
    }

    markProvisionFailure(seller, error, actor);
    throw error;
  }
}

function applyAccountWebhookToSeller(seller, account) {
  if (!seller || !account) return;

  const mappedStatus = mapRazorpayAccountStatus(account.status);
  seller.razorpayAccountStatus = mappedStatus;

  if (mappedStatus === "active") {
    seller.payoutStatus = "enabled";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.PAYOUT_ENABLED;
    seller.razorpayOnboardingError = "";
  } else if (mappedStatus === "suspended") {
    seller.payoutStatus = "suspended";
  } else if (seller.razorpayAccountId) {
    seller.payoutStatus = "blocked";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_CREATED;
  }

  recordComplianceEvent(seller, "razorpay_account_webhook_sync", "system", {
    razorpayAccountStatus: seller.razorpayAccountStatus,
    payoutStatus: seller.payoutStatus,
    linkedAccountOnboardingStatus: seller.linkedAccountOnboardingStatus,
  });
}

function applyRouteProductWebhookToSeller(seller, product) {
  if (!seller || !product) return;

  if (product.id) {
    seller.razorpayProductId = product.id;
  }

  const activationStatus = String(product.activation_status || product.status || "").toLowerCase();
  if (activationStatus === "activated") {
    seller.razorpayAccountStatus = "active";
    seller.payoutStatus = "enabled";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.PAYOUT_ENABLED;
    seller.razorpayOnboardingError = "";
  } else if (activationStatus === "suspended") {
    seller.razorpayAccountStatus = "suspended";
    seller.payoutStatus = "suspended";
  } else if (activationStatus === "needs_clarification" || activationStatus === "rejected") {
    seller.payoutStatus = "blocked";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_FAILED;
    seller.razorpayOnboardingError = `Razorpay Route product status: ${activationStatus}`.slice(0, 500);
  } else if (seller.razorpayAccountId) {
    seller.payoutStatus = "blocked";
    seller.linkedAccountOnboardingStatus = LINKED_ACCOUNT_ONBOARDING.LINKED_ACCOUNT_CREATED;
  }

  recordComplianceEvent(seller, "razorpay_route_product_webhook_sync", "system", {
    razorpayProductId: seller.razorpayProductId || "",
    activationStatus,
    razorpayAccountStatus: seller.razorpayAccountStatus,
    payoutStatus: seller.payoutStatus,
    linkedAccountOnboardingStatus: seller.linkedAccountOnboardingStatus,
  });
}

module.exports = {
  LINKED_ACCOUNT_ONBOARDING,
  applyAccountWebhookToSeller,
  applyRouteProductWebhookToSeller,
  buildLinkedAccountPayload,
  buildStakeholderPayload,
  collectAddressIssues,
  collectLinkedAccountBlockers,
  deleteLinkedAccount,
  fetchAccount,
  fetchRouteProduct,
  fetchStakeholders,
  getSellerBankDetails,
  normalizeBusinessType,
  parseAddressParts,
  provisionVendorLinkedAccount,
  resolveAccountStatus,
  syncLinkedAccountOnboardingStatus,
};

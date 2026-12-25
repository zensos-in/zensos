export type AddressParts = {
  line1: string;
  line2: string;
  city: string;
  state: string;
  country: string;
  pincode: string;
  landmark: string;
};

export type PhoneParts = {
  countryCode: string;
  number: string;
};

export const EMPTY_ADDRESS: AddressParts = {
  line1: "",
  line2: "",
  city: "",
  state: "",
  country: "",
  pincode: "",
  landmark: "",
};

export const DEFAULT_COUNTRY_CODE = "+91";

const PINCODE_SEGMENT_PATTERN = /^\d{4,10}$/;

export function parseAddress(value: string): AddressParts {
  const parts = String(value || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { ...EMPTY_ADDRESS };
  }

  // Legacy 7-part format: line1, line2, city, state, country, pincode, landmark
  const isLegacyPincodeBeforeLandmark =
    parts.length === 7 &&
    PINCODE_SEGMENT_PATTERN.test(parts[5] || "") &&
    !PINCODE_SEGMENT_PATTERN.test(parts[6] || "");

  if (isLegacyPincodeBeforeLandmark) {
    return {
      line1: parts[0] || "",
      line2: parts[1] || "",
      city: parts[2] || "",
      state: parts[3] || "",
      country: parts[4] || "",
      pincode: parts[5] || "",
      landmark: parts[6] || "",
    };
  }

  // Current formatAddress() order (empty parts omitted):
  // [line1, line2?, landmark?, city, state, country, pincode]
  // Anchor from the end so omitted optional fields or commas inside street lines
  // do not shift city, state, country, or pincode.
  if (parts.length >= 4 && PINCODE_SEGMENT_PATTERN.test(parts[parts.length - 1] || "")) {
    const pincode = parts[parts.length - 1] || "";
    const country = parts[parts.length - 2] || "";
    const state = parts[parts.length - 3] || "";
    const city = parts[parts.length - 4] || "";
    const streetParts = parts.slice(0, parts.length - 4);

    if (streetParts.length === 0) {
      return { line1: "", line2: "", landmark: "", city, state, country, pincode };
    }
    if (streetParts.length === 1) {
      return { line1: streetParts[0], line2: "", landmark: "", city, state, country, pincode };
    }
    if (streetParts.length === 2) {
      return { line1: streetParts[0], line2: streetParts[1], landmark: "", city, state, country, pincode };
    }
    if (streetParts.length === 3) {
      return {
        line1: streetParts[0],
        line2: streetParts[1],
        landmark: streetParts[2],
        city,
        state,
        country,
        pincode,
      };
    }

    return {
      line1: streetParts.slice(0, streetParts.length - 2).join(", "),
      line2: streetParts[streetParts.length - 2],
      landmark: streetParts[streetParts.length - 1],
      city,
      state,
      country,
      pincode,
    };
  }

  return {
    line1: parts[0] || "",
    line2: parts[1] || "",
    city: parts[2] || "",
    state: parts[3] || "",
    country: parts[4] || "",
    pincode: parts[5] || "",
    landmark: parts[6] || "",
  };
}

export function formatAddress(parts: AddressParts): string {
  return [
    parts.line1,
    parts.line2,
    parts.landmark,
    parts.city,
    parts.state,
    parts.country,
    parts.pincode,
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(", ");
}

export function getAddressValidationError(address: AddressParts): string {
  if (!address.line1.trim()) return "Address line 1 is required.";
  if (!address.city.trim()) return "City is required.";
  if (!address.state.trim()) return "State is required.";
  if (!address.country.trim()) return "Country is required.";
  if (!address.pincode.trim()) return "Pincode is required.";
  if (!/^\d{4,10}$/.test(address.pincode.trim())) return "Enter a valid pincode.";
  return "";
}

export function parsePhone(value: string): PhoneParts {
  const raw = String(value || "").trim();
  if (!raw) {
    return { countryCode: DEFAULT_COUNTRY_CODE, number: "" };
  }

  if (raw.startsWith("+")) {
    const [code, ...rest] = raw.split(" ");
    const restNumber = rest.join(" ").replace(/\D/g, "");
    if (restNumber) {
      return { countryCode: code, number: restNumber };
    }
  }

  return {
    countryCode: DEFAULT_COUNTRY_CODE,
    number: raw.replace(/\D/g, ""),
  };
}

export function formatPhone(parts: PhoneParts): string {
  const cleanCode = parts.countryCode.trim() || DEFAULT_COUNTRY_CODE;
  const cleanNumber = parts.number.replace(/\D/g, "");
  return cleanNumber ? `${cleanCode} ${cleanNumber}` : "";
}

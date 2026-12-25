import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { useAuth } from "../context/AuthContext";
import { ZensosLogo } from "../components/ZensosLogo";
import { AppIcon } from "../components/ui/AppIcon";
import { AddressFields } from "../components/forms/AddressFields";
import { useI18n } from "../context/I18nContext";
import { useToast } from "../context/ToastContext";
import { DEFAULT_POLICY_CONTENT } from "../constants/policyDefaults";
import { BUSINESS_CATEGORY_OPTIONS, type BusinessCategoryOption } from "../constants/businessCategories";
import { DEFAULT_VENDOR_POLICY_POINTS } from "../constants/vendorPolicyDefaults";
import { Button } from "../components/ui/Button";
import {
  DEFAULT_COUNTRY_CODE,
  EMPTY_ADDRESS,
  formatAddress,
  formatPhone,
  getAddressValidationError,
  type AddressParts,
  type PhoneParts,
} from "../utils/contactFields";
import { compressImage } from "../utils/imageCompressor";
import { uploadToR2 } from "../utils/r2Uploader";
import { api } from "../api/client";

type Mode = "login" | "register";
type Step = "contact" | "otp" | "profile";
type RegisterSection = "contact" | "business" | "bank" | "address" | "kyc" | "policies" | "plan";

const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

// ── Plan metadata (prices must match server PLAN_PRICES & LandingPage pricing) ──
const DELIVERY_PARTNER_ADDON = {
  title: "Delivery Partner Integration",
  subtitle: "(4 options of delivery partner integration + an option of Self/Manual Delivery)",
};

const PLAN_META: Record<
  string,
  {
    displayName: string;
    price: string;
    amountPaise: number;
    color: string;
    subtitle: string;
    features: string[];
    extraFeatures?: string[];
    addOnFeature?: { title: string; subtitle: string };
    popular?: boolean;
  }
> = {
  TRIAL: {
    displayName: "15 Days Free Trial",
    price: "₹0",
    amountPaise: 0,
    color: "#6366f1",
    subtitle: "Try all Starter plan features for free.",
    features: [
      "List up to 10 products",
      "Up to 2 store banners",
      "Unlimited product categories",
      "Up to 5 variants per product",
      "Flexible Inventory Management",
      "Option to add enquiry form",
      "Printable PDF of order copy",
      "Payment Gateway Integration",
      "Settlement in T+2 days",
      "Free ZENSOS subdomain",
      "Real-time Store Analytics",
      "Trust Badge",
      "Email Support",
    ],
  },
  STARTER: {
    displayName: "Starter",
    price: "₹999",
    amountPaise: 99900,
    color: "#6366f1",
    subtitle: "For sellers just getting started",
    features: [
      "List up to 10 products",
      "Up to 2 store banners",
      "Unlimited product categories",
      "Up to 5 variants per product",
      "Flexible Inventory Management",
      "Option to add enquiry form",
      "Printable PDF of order copy",
      "Payment Gateway Integration",
      "Settlement in T+2 days",
      "Free ZENSOS subdomain",
      "Real-time Store Analytics",
      "Trust Badge",
      "Email Support",
    ],
    addOnFeature: DELIVERY_PARTNER_ADDON,
  },
  GROWTH: {
    displayName: "Growth",
    price: "₹1,499",
    amountPaise: 149900,
    color: "#ff751f",
    subtitle: "For sellers ready to scale",
    popular: true,
    features: [
      "List up to 20 products",
      "Up to 3 store banners",
      "Unlimited product categories",
      "Up to 8 variants per product",
      "Flexible Inventory Management",
      "Option to add enquiry form",
      "Printable PDF of order copy",
      "Payment Gateway Integration",
      "Settlement in T+2 days",
      "Free ZENSOS subdomain",
      "Real-time Store Analytics",
      "Trust Badge",
      "Email and Call Support",
    ],
    addOnFeature: DELIVERY_PARTNER_ADDON,
  },
  BUSINESS: {
    displayName: "Business",
    price: "₹2,499",
    amountPaise: 249900,
    color: "#10b981",
    subtitle: "For established sellers",
    features: [
      "List up to 30 products",
      "Up to 5 store banners",
      "Unlimited product categories",
      "Up to 10 variants per product",
      "Flexible Inventory Management",
      "Option to add enquiry form",
      "Printable PDF of order copy",
      "Payment Gateway Integration",
      "Settlement in T+2 days",
      "Free ZENSOS subdomain",
      "Real-time Store Analytics",
      "Trust Badge",
      "Priority Support on Call",
    ],
    extraFeatures: [
      "Instagram Reels Integration",
      "Coupon Code Integration",
    ],
    addOnFeature: DELIVERY_PARTNER_ADDON,
  },
};

function getPlanPricing(planName: string, cycle: "MONTHLY" | "QUARTERLY" = "MONTHLY") {
  if (planName === "TRIAL") {
    return {
      baseAmount: 0,
      originalAmount: 0,
      gstAmount: 0,
      totalAmount: 0,
      displayPrice: "₹0",
      displayOriginal: "",
      displayCycle: "/ 15 Days",
      perMonthPrice: "Free",
      totalWithGstText: "Free",
      cycleLabel: "15-Day Free Trial",
      isPaid: false,
    };
  }

  const monthlyBase = planName === "STARTER" ? 999 : planName === "GROWTH" ? 1499 : planName === "BUSINESS" ? 2499 : 0;
  const monthlyOriginal = planName === "STARTER" ? 1299 : planName === "GROWTH" ? 1799 : planName === "BUSINESS" ? 2799 : 0;
  const months = cycle === "QUARTERLY" ? 3 : 1;
  const baseAmount = monthlyBase * months;
  const originalAmount = monthlyOriginal * months;
  const gstAmount = Math.round(baseAmount * 0.18 * 100) / 100;
  const totalAmount = baseAmount + gstAmount;

  return {
    baseAmount,
    originalAmount,
    gstAmount,
    totalAmount,
    displayPrice: `₹${baseAmount.toLocaleString("en-IN")}`,
    displayOriginal: `₹${originalAmount.toLocaleString("en-IN")}`,
    displayCycle: cycle === "QUARTERLY" ? "/3 mo" : "/mo",
    perMonthPrice: `₹${monthlyBase.toLocaleString("en-IN")}/mo`,
    totalWithGstText: `₹${totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    cycleLabel: cycle === "QUARTERLY" ? "Quarterly (3 Months)" : "Monthly (1 Month)",
    isPaid: true,
  };
}

// ── Razorpay script loader ─────────────────────────────────────────────────────
function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if ((window as any).Razorpay) { resolve(true); return; }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function normalizePan(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
}

function ImageUploadField({
  value,
  onChange,
  onDeleteUrl,
  folder = "uploads",
  isPrivate = false,
  placeholder,
}: {
  value: string;
  onChange: (url: string) => void;
  onDeleteUrl?: (deleteUrl: string) => void;
  folder?: string;
  isPrivate?: boolean;
  placeholder: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadError("");
    try {
      const compressedFile = await compressImage(file, 0.75, 1200, 1200, false);
      const isPrivateDoc = isPrivate || folder === "kyc";
      const { url, key } = await uploadToR2({
        file: compressedFile,
        folder,
        isPrivate: isPrivateDoc,
        publicUpload: true, // Registration happens before auth — use unauthenticated endpoint
      });
      onChange(url);
      if (onDeleteUrl) {
        onDeleteUrl(key);
      }
    } catch (err: any) {
      console.error(err);
      setUploadError(err?.message || "Upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <label className={`inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-orange-100 bg-orange-50/70 text-orange-700 shadow-sm px-4 py-2.5 text-sm font-semibold transition hover:bg-orange-100 sm:w-auto dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400 dark:hover:bg-orange-950/60 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
          <AppIcon name={uploading ? "pending" : "upload"} className="text-[18px]" />
          {uploading ? "Uploading..." : "Upload"}
          <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" onChange={handleFile} />
        </label>
      </div>
      {value ? (
        <a href={value} target="_blank" rel="noreferrer">
          <img src={value} alt="Proof preview" className="h-24 w-full rounded-xl border border-slate-200 object-cover sm:h-28" />
        </a>
      ) : null}
      {uploadError ? <p className="text-xs text-rose-600">{uploadError}</p> : null}
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { sendOtp, verifyOtp, register } = useAuth();
  const { t } = useI18n();
  const { showError } = useToast();

  // Auto-select tab from ?tab=register URL param
  const initialMode = searchParams.get("tab") === "register" ? "register" : "login";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>("contact");
  const [registerSection, setRegisterSection] = useState<RegisterSection>("contact");

  // Shared fields
  const [phone, setPhone] = useState<PhoneParts>({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");

  // Business / onboarding fields (Register mode Step 1 + Login mode Step 3)
  const [businessName, setBusinessName] = useState("");
  const [businessCategory, setBusinessCategory] = useState<BusinessCategoryOption>("Fashion Accessories");
  const [businessCategoryOther, setBusinessCategoryOther] = useState("");
  const [businessAddress, setBusinessAddress] = useState<AddressParts>(EMPTY_ADDRESS);
  const [businessGST, setBusinessGST] = useState("");
  const [pan, setPan] = useState("");
  const [panHolderName, setPanHolderName] = useState("");
  const [panDocumentUrl, setPanDocumentUrl] = useState("");
  const [panDocumentDeleteUrl, setPanDocumentDeleteUrl] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankIfsc, setBankIfsc] = useState("");
  const [businessLogo, setBusinessLogo] = useState("");
  const [idProofUrl, setIdProofUrl] = useState("");
  const [idProofDeleteUrl, setIdProofDeleteUrl] = useState("");
  const [addressProofUrl, setAddressProofUrl] = useState("");
  const [addressProofDeleteUrl, setAddressProofDeleteUrl] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState<PhoneParts>({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
  const [callNumber, setCallNumber] = useState<PhoneParts>({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
  const [policyChecks, setPolicyChecks] = useState<Record<string, boolean>>(
    () => Object.fromEntries(DEFAULT_VENDOR_POLICY_POINTS.map((_, index) => [String(index), false]))
  );
  const [showTermsModal, setShowTermsModal] = useState(false);
  const selectedBusinessCategory = businessCategory === "Other"
    ? businessCategoryOther.trim()
    : businessCategory;
  const allPoliciesAccepted = Object.values(policyChecks).every(Boolean);

  const [submitting, setSubmitting] = useState(false);
  const leadSubmittingRef = useRef(false);
  const [paymentProcessing, setPaymentProcessing] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<string>(
    searchParams.get("plan")?.toUpperCase() || "TRIAL"
  );
  const [billingCycle, setBillingCycle] = useState<"MONTHLY" | "QUARTERLY">(
    searchParams.get("billingCycle")?.toUpperCase() === "QUARTERLY" ? "QUARTERLY" : "MONTHLY"
  );
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const isPaidPlan = selectedPlan !== "TRIAL";

  useEffect(() => {
    if (error) showError(error);
  }, [error, showError]);

  const phoneDigits = phone.number.replace(/\D/g, "");

  const phoneError =
    phone.number.trim().length === 0
      ? "Phone number is required."
      : phoneDigits.length !== 10
        ? "Enter a valid 10-digit phone number."
        : "";

  const emailError =
    phoneError
      ? "" // don't validate email until phone is valid
      : email.trim().length === 0
        ? "Email address is required."
        : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? "Enter a valid email address."
          : "";
  const businessNameError =
    (mode === "register" || step === "profile") && businessName.length > 0 && businessName.trim().length < 3
      ? "Business name should be at least 3 characters."
      : "";
  const otpError =
    otp.length > 0 && otp.length < 6 ? "OTP must be 6 digits." : "";
  const normalizedPan = normalizePan(pan);
  const panError =
    pan.trim().length === 0
      ? "PAN number is required."
      : !PAN_PATTERN.test(normalizedPan)
        ? "Enter PAN in ABCDE1234F format."
        : "";
  const panHolderNameError =
    panHolderName.trim().length === 0 ? "PAN holder legal name is required." : "";

  const canSendOtp =
    phoneDigits.length === 10 &&
    !emailError &&
    (mode !== "register" ||
      (businessName.trim().length >= 3 &&
        !panError &&
        !panHolderNameError &&
        allPoliciesAccepted));
  const canVerifyOtp = otp.length === 6;
  const canCompleteProfile =
    businessName.trim().length >= 3 &&
    !panError &&
    !panHolderNameError &&
    !getAddressValidationError(businessAddress) &&
    panDocumentUrl.trim().length > 0 &&
    allPoliciesAccepted;
  const registerSections: { key: RegisterSection; label: string }[] = [
    { key: "contact", label: "Contact" },
    { key: "business", label: "Business" },
    { key: "bank", label: "Bank" },
    { key: "address", label: "Address" },
    { key: "kyc", label: "KYC" },
    { key: "policies", label: "Policies" },
    { key: "plan", label: "Plan" },
  ];
  const registerSectionIndex = registerSections.findIndex((item) => item.key === registerSection);
  const isFirstRegisterSection = registerSectionIndex <= 0;
  const isLastRegisterSection = registerSectionIndex === registerSections.length - 1;

  function errMsg(err: unknown, fallback: string) {
    if (axios.isAxiosError(err)) {
      const data = err.response?.data;
      const msg = data?.message || fallback;
      const detail = data?.detail ? ` → ${data.detail}` : "";
      return msg + detail;
    }
    return fallback;
  }

  function switchMode(newMode: Mode) {
    setMode(newMode);
    setStep("contact");
    setRegisterSection("contact");
    setError("");
    setInfo("");
    setOtp("");
    setBusinessCategory("Fashion Accessories");
    setBusinessCategoryOther("");
    setPolicyChecks(Object.fromEntries(DEFAULT_VENDOR_POLICY_POINTS.map((_, index) => [String(index), false])));
    setPhone({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
    setWhatsappNumber({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
    setCallNumber({ countryCode: DEFAULT_COUNTRY_CODE, number: "" });
    setBusinessAddress(EMPTY_ADDRESS);
    setBankAccountName("");
    setBankName("");
    setBankAccountNumber("");
    setBankIfsc("");
    setPan("");
    setPanHolderName("");
    setPanDocumentUrl("");
  }

  function moveToRegisterWithContext(message: string) {
    setMode("register");
    setStep("contact");
    setRegisterSection("contact");
    setOtp("");
    setError("");
    setInfo(message);
  }

  function getRegisterSectionError(section: RegisterSection) {
    if (section === "contact") {
      if (!phone.number.trim()) return "Phone number is required.";
      if (phoneDigits.length !== 10) return "Enter a valid 10-digit phone number.";
      if (!email.trim()) return "Email address is required.";
      if (emailError) return emailError;
    }
    if (section === "business") {
      if (!businessName.trim()) return "Business name is required.";
      if (businessName.trim().length < 3) return "Business name should be at least 3 characters.";
      if (!selectedBusinessCategory) return "Please select business category.";
    }
    if (section === "address") {
      const addressError = getAddressValidationError(businessAddress);
      if (addressError) return addressError;
    }
    if (section === "kyc") {
      if (panError) return panError;
      if (panHolderNameError) return panHolderNameError;
      if (!panDocumentUrl.trim()) return "Please upload your PAN card document before continuing.";
      if (!idProofUrl.trim()) return "Please add ID proof before continuing.";
      if (!addressProofUrl.trim()) return "Please add address proof before continuing.";
    }
    if (section === "policies" && !allPoliciesAccepted) {
      return "Please accept all vendor policy checklist items to continue.";
    }
    return "";
  }

  function goToRegisterSection(nextIndex: number) {
    const next = registerSections[nextIndex]?.key;
    if (next) {
      setRegisterSection(next);
      setError("");
      setInfo("");
    }
  }

  async function handleRegisterSectionSubmit(e: FormEvent) {
    e.preventDefault();
    if (leadSubmittingRef.current) return;
    const sectionError = getRegisterSectionError(registerSection);
    if (sectionError) {
      setError(sectionError);
      return;
    }
    if (!isLastRegisterSection) {
      if (registerSection === "contact") {
        leadSubmittingRef.current = true;
        setSubmitting(true);
        setError("");
        try {
          await api.post("/auth/registration-lead", {
            email: email.trim(),
            phone: `${phone.countryCode}${phoneDigits}`,
          });
        } catch (err) {
          setError(errMsg(err, "Could not save your contact details. Please try again."));
          return;
        } finally {
          leadSubmittingRef.current = false;
          setSubmitting(false);
        }
      }
      goToRegisterSection(registerSectionIndex + 1);
      return;
    }
    await handleSendOtp(e);
  }

  // ── Step 1: Send OTP ─────────────────────────────────────────────────────
  async function handleSendOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!phone.number.trim()) { setError("Phone number is required."); return; }
    if (phoneDigits.length !== 10) { setError("Enter a valid 10-digit phone number."); return; }
    if (!email.trim()) { setError("Email address is required."); return; }
    if (emailError) { setError(emailError); return; }
    if (mode === "register" && !businessName.trim()) {
      setError("Business name is required.");
      return;
    }
    if (mode === "register" && !selectedBusinessCategory) {
      setError("Please select business category.");
      return;
    }
    if (mode === "register" && !allPoliciesAccepted) {
      setError("Please accept all vendor policy checklist items to continue.");
      return;
    }
    if (mode === "register" && (panError || panHolderNameError)) {
      setError(panError || panHolderNameError);
      return;
    }
    if (mode === "register") {
      const addressError = getAddressValidationError(businessAddress);
      if (addressError) {
        setError(addressError);
        return;
      }
      if (!panDocumentUrl.trim()) {
        setError("Please upload your PAN card document before continuing.");
        return;
      }
    }
    setSubmitting(true);
    try {
      const result = await sendOtp({
        phone: phoneDigits,
        email: email.trim(),
        intent: mode,
      });
      setInfo(result.message || "OTP sent to your email. Enter it below to continue.");
      setStep("otp");
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data?.redirectTo === "register") {
        moveToRegisterWithContext("No account found for this phone number. Please complete registration to continue.");
        return;
      }
      setError(errMsg(err, "Could not send OTP. Check your details."));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Step 2: Verify OTP ───────────────────────────────────────────────────
  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!otp.trim()) { setError("Please enter the OTP."); return; }
    if (otp.trim().length !== 6) { setError("OTP must be 6 digits."); return; }
    setSubmitting(true);
    try {
      const { isProfileComplete } = await verifyOtp({
        phone: phoneDigits || undefined,
        email: email.trim(),
        otp: otp.trim(),
      });

      if (mode === "register") {
        // ── Paid plan: trigger Razorpay payment first, then register ──────────
        if (selectedPlan !== "TRIAL") {
          setSubmitting(false);
          setPaymentProcessing(true);
          try {
            // Create a Razorpay order (user is now authenticated after OTP verify)
            const purchaseRes = await api.post<{
              orderId: string;
              amountPaise: number;
              currency: string;
              subscriptionId: string;
              planType: string;
              keyId: string;
            }>("/subscriptions/purchase", {
              planType: selectedPlan,
              billingCycle,
              durationMonths: billingCycle === "QUARTERLY" ? 3 : 1,
            });
            const { orderId, amountPaise, currency, subscriptionId, keyId } = purchaseRes.data;

            // Helper: complete registration after payment
            const completeRegistration = async (paymentId: string, razorpayOrderId: string, signature: string) => {
              // Verify payment on server
              await api.post("/subscriptions/verify", {
                razorpay_order_id: razorpayOrderId,
                razorpay_payment_id: paymentId,
                razorpay_signature: signature,
                subscriptionId,
              });
              // Register the store
              await register({
                businessName: businessName.trim(),
                businessCategory: selectedBusinessCategory || undefined,
                termsAccepted: allPoliciesAccepted,
                businessEmail: email.trim(),
                businessAddress: formatAddress(businessAddress) || undefined,
                businessAddressParts: businessAddress,
                businessGST: businessGST.trim() || undefined,
                upiId: upiId.trim() || undefined,
                bankAccountName: bankAccountName.trim() || undefined,
                bankName: bankName.trim() || undefined,
                bankAccountNumber: bankAccountNumber.trim() || undefined,
                bankIfsc: bankIfsc.trim().toUpperCase() || undefined,
                pan: normalizedPan,
                panHolderName: panHolderName.trim(),
                panDocumentUrl: panDocumentUrl.trim() || undefined,
                panDocumentDeleteUrl: panDocumentDeleteUrl.trim() || undefined,
                businessLogo: businessLogo.trim() || undefined,
                idProofUrl: idProofUrl.trim() || undefined,
                idProofDeleteUrl: idProofDeleteUrl.trim() || undefined,
                addressProofUrl: addressProofUrl.trim() || undefined,
                addressProofDeleteUrl: addressProofDeleteUrl.trim() || undefined,
                whatsappNumber: formatPhone(whatsappNumber) || undefined,
                callNumber: formatPhone(callNumber) || undefined,
                plan: selectedPlan,
              });
              navigate("/dashboard", { replace: true });
            };

            // Mock order path (dev / no Razorpay keys)
            if (orderId.startsWith("mock_order_")) {
              await completeRegistration(
                "mock_payment_" + Date.now(),
                orderId,
                "mock_signature"
              );
              setPaymentProcessing(false);
              return;
            }

            // Real Razorpay checkout
            const scriptLoaded = await loadRazorpayScript();
            if (!scriptLoaded) {
              setError("Failed to load Razorpay payment gateway. Please check your internet connection.");
              setPaymentProcessing(false);
              return;
            }

            const rzpKey = keyId || import.meta.env.VITE_RAZORPAY_KEY_ID || "rzp_test_mock_id";
            const options = {
              key: rzpKey,
              amount: amountPaise,
              currency: currency || "INR",
              name: "ZENSOS",
              description: `${selectedPlan} Plan (${billingCycle === "QUARTERLY" ? "Quarterly · 3 Months" : "Monthly · 1 Month"}) Subscription`,
              order_id: orderId,
              handler: async function (response: any) {
                try {
                  await completeRegistration(
                    response.razorpay_payment_id,
                    response.razorpay_order_id,
                    response.razorpay_signature
                  );
                } catch (err) {
                  setError(errMsg(err, "Payment verified but store setup failed. Please contact support."));
                } finally {
                  setPaymentProcessing(false);
                }
              },
              prefill: {
                name: businessName.trim() || "",
                email: email.trim(),
                contact: phoneDigits ? `+91${phoneDigits}` : "",
              },
              theme: { color: "#ff751f" },
              modal: {
                ondismiss: function () {
                  setPaymentProcessing(false);
                  setInfo("Payment was cancelled. Complete payment to activate your store.");
                },
              },
            };

            const rzp = new (window as any).Razorpay(options);
            rzp.on("payment.failed", function (response: any) {
              setError("Payment failed: " + (response.error?.description || "Transaction failed. Please try again."));
              setPaymentProcessing(false);
            });
            rzp.open();
          } catch (err) {
            setError(errMsg(err, "Could not initiate payment. Please try again."));
            setPaymentProcessing(false);
          }
          return;
        }

        // ── Free TRIAL plan: register directly ────────────────────────────────
        await register({
          businessName: businessName.trim(),
          businessCategory: selectedBusinessCategory || undefined,
          termsAccepted: allPoliciesAccepted,
          businessEmail: email.trim(),
          businessAddress: formatAddress(businessAddress) || undefined,
          businessAddressParts: businessAddress,
          businessGST: businessGST.trim() || undefined,
          upiId: upiId.trim() || undefined,
          bankAccountName: bankAccountName.trim() || undefined,
          bankName: bankName.trim() || undefined,
          bankAccountNumber: bankAccountNumber.trim() || undefined,
          bankIfsc: bankIfsc.trim().toUpperCase() || undefined,
          pan: normalizedPan,
          panHolderName: panHolderName.trim(),
          panDocumentUrl: panDocumentUrl.trim() || undefined,
          panDocumentDeleteUrl: panDocumentDeleteUrl.trim() || undefined,
          businessLogo: businessLogo.trim() || undefined,
          idProofUrl: idProofUrl.trim() || undefined,
          idProofDeleteUrl: idProofDeleteUrl.trim() || undefined,
          addressProofUrl: addressProofUrl.trim() || undefined,
          addressProofDeleteUrl: addressProofDeleteUrl.trim() || undefined,
          whatsappNumber: formatPhone(whatsappNumber) || undefined,
          callNumber: formatPhone(callNumber) || undefined,
          plan: selectedPlan,
        });
        navigate("/dashboard", { replace: true });
      } else {
        // Login mode
        if (isProfileComplete) {
          navigate("/dashboard", { replace: true });
        } else {
          moveToRegisterWithContext("Please complete registration to continue.");
        }
      }
    } catch (err) {
      setError(errMsg(err, "Invalid or expired OTP. Try again."));
    } finally {
      setSubmitting(false);
    }
  }

  // ── Step 3 (Login mode only): Complete profile for new accounts ──────────
  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!businessName.trim()) { setError("Business name is required."); return; }
    if (businessName.trim().length < 3) { setError("Business name should be at least 3 characters."); return; }
    if (!selectedBusinessCategory) { setError("Please select business category."); return; }
    if (panError || panHolderNameError) { setError(panError || panHolderNameError); return; }
    const addressError = getAddressValidationError(businessAddress);
    if (addressError) { setError(addressError); return; }
    if (!panDocumentUrl.trim()) { setError("Please upload your PAN card document before continuing."); return; }
    if (!allPoliciesAccepted) { setError("Please accept all vendor policy checklist items to continue."); return; }
    setSubmitting(true);
    try {
      await register({
        businessName: businessName.trim(),
        businessCategory: selectedBusinessCategory || undefined,
        termsAccepted: allPoliciesAccepted,
        businessEmail: email.trim(),
        businessAddress: formatAddress(businessAddress) || undefined,
        businessAddressParts: businessAddress,
        businessGST: businessGST.trim() || undefined,
        upiId: upiId.trim() || undefined,
        bankAccountName: bankAccountName.trim() || undefined,
        bankName: bankName.trim() || undefined,
        bankAccountNumber: bankAccountNumber.trim() || undefined,
        bankIfsc: bankIfsc.trim().toUpperCase() || undefined,
        pan: normalizedPan,
        panHolderName: panHolderName.trim(),
        panDocumentUrl: panDocumentUrl.trim() || undefined,
        panDocumentDeleteUrl: panDocumentDeleteUrl.trim() || undefined,
        businessLogo: businessLogo.trim() || undefined,
        idProofUrl: idProofUrl.trim() || undefined,
        idProofDeleteUrl: idProofDeleteUrl.trim() || undefined,
        addressProofUrl: addressProofUrl.trim() || undefined,
        addressProofDeleteUrl: addressProofDeleteUrl.trim() || undefined,
        whatsappNumber: formatPhone(whatsappNumber) || undefined,
        callNumber: formatPhone(callNumber) || undefined,
        plan: selectedPlan,
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(errMsg(err, "Could not complete registration. Try again."));
    } finally {
      setSubmitting(false);
    }
  }

  // Step indicator config
  const loginSteps: { key: Step; label: string }[] = [
    { key: "contact", label: "Phone" },
    { key: "otp", label: "OTP" },
    { key: "profile", label: "Profile" },
  ];
  const registerSteps: { key: Step; label: string }[] = [
    { key: "contact", label: "Details" },
    { key: "otp", label: "Verify" },
  ];
  const activeSteps = mode === "login" ? loginSteps : registerSteps;
  const currentStepIndex = activeSteps.findIndex((s) => s.key === step);

  return (
    <>
      <main className="mx-auto grid min-h-[calc(100vh-72px)] w-full max-w-7xl items-start gap-6 px-3 py-6 sm:px-4 sm:py-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-10">

        {/* ── Left: Hero ─────────────────────────────────────────────── */}
        <section className="order-2 space-y-6 text-center lg:order-1 lg:space-y-7 lg:text-left">
          <div className="inline-flex items-center rounded-2xl border border-orange-100 bg-white/85 px-4 py-2 shadow-sm dark:border-orange-900/40 dark:bg-slate-950/80">
            <ZensosLogo size="md" alt="ZENSOS" />
          </div>
          <h1 className="font-heading text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl dark:text-slate-100">
            {mode === "login"
              ? "Welcome back to ZENSOS."
              : "Open your ZENSOS store and start selling today."}
          </h1>
          <p className="mx-auto max-w-xl text-base leading-7 text-slate-600 sm:text-lg lg:mx-0 dark:text-slate-300">
            {mode === "login"
              ? "Enter your registered phone and email, verify with OTP, and jump straight into your store dashboard."
              : "Register with your phone and email, verify with OTP, Start Selling - all in under 10 minutes."}
          </p>

          <div className="grid gap-3 text-left sm:grid-cols-3">
            {[
              { title: "Fast onboarding", detail: "OTP-based sign in and setup", icon: "login" },
              { title: "Built for sellers", detail: "Business profile + payments", icon: "store" },
              { title: "Share instantly", detail: "Launch your store link fast", icon: "share" },
            ].map((item) => (
              <div key={item.title} className="surface-card rounded-[24px] p-4">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950">
                  <AppIcon name={item.icon as Parameters<typeof AppIcon>[0]["name"]} className="text-[22px]" />
                </span>
                <p className="mt-4 text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{item.detail}</p>
              </div>
            ))}
          </div>

          {/* Step indicators */}
          {mode !== "register" && (
            <div className="flex flex-wrap items-start justify-center gap-3 lg:justify-start">
              {activeSteps.map((s, i) => (
                <div key={s.key} className="flex items-start gap-2">
                  <div className="flex flex-col items-center gap-1">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl border text-sm font-bold transition-all duration-300 ${i < currentStepIndex
                        ? "border-orange-100 bg-orange-50 text-orange-600 shadow-sm dark:border-orange-900/50 dark:bg-orange-950/40 dark:text-orange-400"
                        : i === currentStepIndex
                          ? "border-orange-200 bg-orange-50 text-orange-600 ring-4 ring-orange-100/50 shadow-sm dark:border-orange-800/50 dark:bg-orange-950/50 dark:text-orange-300 dark:ring-orange-950/60"
                          : "border-slate-100 bg-slate-50 text-slate-400 shadow-sm dark:border-slate-800/50 dark:bg-slate-900/40"
                        }`}
                    >
                      {i < currentStepIndex ? <AppIcon name="check" className="text-[18px]" /> : String(i + 1)}
                    </div>
                    <span
                      className={`text-[10px] font-semibold tracking-wide ${i === currentStepIndex ? "text-orange-700" : "text-slate-400"
                        }`}
                    >
                      {s.label}
                    </span>
                  </div>
                  {i < activeSteps.length - 1 && (
                    <div
                      className={`mt-5 h-0.5 w-8 rounded transition-all duration-300 ${i < currentStepIndex ? "bg-orange-400" : "bg-slate-200 dark:bg-slate-850"
                        }`}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ── Right: Form Card ───────────────────────────────────────── */}
        <section className="surface-card-strong order-1 mx-auto w-full max-w-xl rounded-[32px] p-5 sm:p-7 lg:order-2">

          {/* Mode Toggle Tabs */}
          <div className="mb-6 flex rounded-2xl border border-slate-200 bg-slate-50/90 p-1 dark:border-slate-700 dark:bg-slate-900/90">
            {(["login", "register"] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-center text-sm font-semibold transition-all duration-200 ${mode === m
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-slate-100"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
              >
                {m === "login"
                  ? <><AppIcon name="login" className="text-[20px]" /> {t("auth.login", "Login")}</>
                  : <><AppIcon name="register" className="text-[20px]" /> {t("auth.register", "Register")}</>}
              </button>
            ))}
          </div>

          {/* ── Step 1: Contact (Login) or Details (Register) ── */}
          {step === "contact" && (
            <>
              <h2 className="font-heading text-2xl font-bold text-slate-900">
                {mode === "login" ? "Sign in to Your ZENSOS Store" : "Create Your ZENSOS Store"}
              </h2>
              <p className="mt-1.5 text-sm text-slate-500">
                {mode === "login"
                  ? "Enter your registered phone number and email address. We'll send a one-time password to your email."
                  : "Complete each section, then verify your account with an email OTP."}
              </p>
              {mode === "register" && (
                <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-900/70">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase text-orange-700">
                      Step {registerSectionIndex + 1} of {registerSections.length}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {registerSections.map((item, index) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          if (index <= registerSectionIndex) goToRegisterSection(index);
                        }}
                        className={`flex-1 sm:flex-none min-h-10 min-w-[70px] rounded-xl border px-3 py-2 text-center text-[12px] font-semibold transition ${index === registerSectionIndex
                          ? "border-orange-500 bg-white text-orange-700 shadow-sm dark:border-orange-500 dark:bg-slate-950 dark:text-orange-400"
                          : index < registerSectionIndex
                            ? "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-900/40 dark:bg-orange-950/20 dark:text-orange-400"
                            : "border-slate-200 bg-white/70 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500"
                          }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form
                className={`mt-5 ${mode === "register" ? "grid gap-3 sm:grid-cols-2" : "space-y-4"}`}
                noValidate={mode === "register"}
                onSubmit={mode === "register" ? handleRegisterSectionSubmit : handleSendOtp}
              >
                {/* Phone */}
                <label className={`space-y-1 ${mode === "register" && registerSection !== "contact" ? "hidden" : "block"}`}>
                  <span className="text-sm font-semibold text-slate-700">Phone number *</span>
                  <div className="grid grid-cols-[80px_1fr] gap-2">
                    <input
                      className="min-w-0 rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                      value={phone.countryCode}
                      readOnly
                      disabled
                      placeholder="+91"
                    />
                    <input
                      className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50 sm:text-sm"
                      placeholder="9876543210"
                      value={phone.number}
                      onChange={(e) => setPhone((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                      required={mode === "login" || registerSection === "contact"}
                    />
                  </div>
                  {phoneError && <span className="text-xs text-rose-600">{phoneError}</span>}
                </label>

                {/* Email */}
                <label className={`space-y-1 ${mode === "register" && registerSection !== "contact" ? "hidden" : "block"}`}>
                  <span className="text-sm font-semibold text-slate-700">
                    Email address *
                  </span>
                  <input
                    type="email"
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-base text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50 sm:text-sm"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={mode === "login" || registerSection === "contact"}
                  />
                  {emailError && <span className="text-xs text-rose-600">{emailError}</span>}
                </label>

                {/* ── Register Mode: Extra Business Fields ── */}
                {mode === "register" && (
                  <>
                    {/* Divider */}
                    <div className={`sm:col-span-2 ${registerSection === "business" ? "flex" : "hidden"} items-center gap-3 pt-1`}>
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-semibold uppercase text-slate-400">
                        Business Info
                      </span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    {/* Business Name */}
                    <label className={`space-y-1 sm:col-span-2 ${registerSection === "business" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Business name *</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="Star Astro Academy"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        required={registerSection === "business"}
                      />
                      {businessNameError && <span className="text-xs text-rose-600">{businessNameError}</span>}
                    </label>
                    <label className={`space-y-1 sm:col-span-2 ${registerSection === "business" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Business category *</span>
                      <select
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        value={businessCategory}
                        onChange={(e) => setBusinessCategory(e.target.value as BusinessCategoryOption)}
                        required={registerSection === "business"}
                      >
                        {BUSINESS_CATEGORY_OPTIONS.map((option) => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </label>
                    {businessCategory === "Other" && (
                      <label className={`space-y-1 sm:col-span-2 ${registerSection === "business" ? "block" : "hidden"}`}>
                        <span className="text-sm font-semibold text-slate-700">Enter business category *</span>
                        <input
                          className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                          value={businessCategoryOther}
                          onChange={(e) => setBusinessCategoryOther(e.target.value)}
                          placeholder="Type your business category"
                          required={registerSection === "business"}
                        />
                      </label>
                    )}

                    <div className={`sm:col-span-2 ${registerSection === "bank" ? "flex" : "hidden"} items-center gap-3 pt-1`}>
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-semibold uppercase text-slate-400">Bank & Payments</span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    <label className={`space-y-1 ${registerSection === "bank" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">UPI ID</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="seller@okaxis"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                      />
                    </label>
                    <label className={`space-y-1 ${registerSection === "bank" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Account holder name *</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="Name as per bank account"
                        value={bankAccountName}
                        required={registerSection === "bank"}
                        onChange={(e) => setBankAccountName(e.target.value)}
                      />
                    </label>
                    <label className={`space-y-1 ${registerSection === "bank" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Bank name *</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="HDFC Bank"
                        value={bankName}
                        required={registerSection === "bank"}
                        onChange={(e) => setBankName(e.target.value)}
                      />
                    </label>
                    <label className={`space-y-1 ${registerSection === "bank" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Account number *</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="123456789012"
                        value={bankAccountNumber}
                        required={registerSection === "bank"}
                        onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ""))}
                      />
                    </label>
                    <label className={`space-y-1 ${registerSection === "bank" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">IFSC code *</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm uppercase outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="HDFC0001234"
                        value={bankIfsc}
                        required={registerSection === "bank"}
                        onChange={(e) => setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))}
                      />
                    </label>

                    <div className={`sm:col-span-2 ${registerSection === "address" ? "flex" : "hidden"} items-center gap-3 pt-1`}>
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-semibold uppercase text-slate-400">Address & Contact</span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    <div className={registerSection === "address" ? "contents" : "hidden"}>
                      <AddressFields
                        value={businessAddress}
                        onChange={setBusinessAddress}
                        inputClassName="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        required={registerSection === "address"}
                      />
                    </div>

                    {/* WhatsApp */}
                    <label className={`space-y-1 ${registerSection === "address" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">WhatsApp number</span>
                      <div className="grid grid-cols-[80px_1fr] gap-2">
                        <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" value={whatsappNumber.countryCode} readOnly disabled placeholder="+91" />
                        <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" placeholder="9876543210" value={whatsappNumber.number} onChange={(e) => setWhatsappNumber((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 10) }))} />
                      </div>
                    </label>
                    <label className={`space-y-1 ${registerSection === "address" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Call number</span>
                      <div className="grid grid-cols-[80px_1fr] gap-2">
                        <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" value={callNumber.countryCode} readOnly disabled placeholder="+91" />
                        <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" placeholder="9876543210" value={callNumber.number} onChange={(e) => setCallNumber((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 10) }))} />
                      </div>
                    </label>

                    {/* GST */}
                    <label className={`space-y-1 ${registerSection === "address" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">GST number (optional)</span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="22AAAAA0000A1Z5"
                        value={businessGST}
                        onChange={(e) => setBusinessGST(e.target.value)}
                      />
                    </label>
                    {/* KYC Documents */}
                    <div className={`sm:col-span-2 ${registerSection === "kyc" ? "flex" : "hidden"} items-center gap-3 pt-1`}>
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-semibold uppercase text-slate-400">PAN & KYC Documents</span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>
                    <label className={`space-y-1 ${registerSection === "kyc" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">PAN number <span className="text-rose-500">*</span></span>
                      <input
                        className={`w-full rounded-xl border px-3 py-2.5 text-sm uppercase outline-none transition focus:ring-2 ${pan && panError
                          ? "border-rose-300 focus:border-rose-400 focus:ring-rose-50"
                          : "border-slate-200 focus:border-orange-500 focus:ring-orange-50"
                          }`}
                        placeholder="ABCDE1234F"
                        maxLength={10}
                        value={pan}
                        onChange={(e) => setPan(normalizePan(e.target.value))}
                        required={registerSection === "kyc"}
                      />
                      {(panError && pan) || (!pan && registerSection === "kyc") ? (
                        <span className="text-xs text-rose-600">{panError}</span>
                      ) : (
                        <span className="text-xs text-slate-400">Required for Razorpay linked account and settlements.</span>
                      )}
                    </label>
                    <label className={`space-y-1 ${registerSection === "kyc" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">PAN holder legal name <span className="text-rose-500">*</span></span>
                      <input
                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                        placeholder="Name exactly as on PAN"
                        value={panHolderName}
                        onChange={(e) => setPanHolderName(e.target.value)}
                        required={registerSection === "kyc"}
                      />
                      {panHolderNameError && panHolderName.length === 0 ? (
                        <span className="text-xs text-rose-600">{panHolderNameError}</span>
                      ) : null}
                    </label>
                    <label className={`space-y-1 sm:col-span-2 ${registerSection === "kyc" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">PAN document <span className="text-rose-500">*</span></span>
                      <p className="text-xs text-slate-400">Upload a clear photo or scan of your PAN card.</p>
                      <ImageUploadField
                        value={panDocumentUrl}
                        onChange={setPanDocumentUrl}
                        onDeleteUrl={setPanDocumentDeleteUrl}
                        placeholder="Paste image URL of your PAN card..."
                      />
                    </label>
                    <label className={`space-y-1 sm:col-span-2 ${registerSection === "kyc" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">ID Proof <span className="text-rose-500">*</span></span>
                      <p className="text-xs text-slate-400">Aadhaar, PAN, Passport, Voter ID, Driving Licence</p>
                      <ImageUploadField
                        value={idProofUrl}
                        onChange={setIdProofUrl}
                        onDeleteUrl={setIdProofDeleteUrl}
                        placeholder="Paste image URL of your ID proof..."
                      />
                    </label>
                    <label className={`space-y-1 sm:col-span-2 ${registerSection === "kyc" ? "block" : "hidden"}`}>
                      <span className="text-sm font-semibold text-slate-700">Address Proof <span className="text-rose-500">*</span></span>
                      <p className="text-xs text-slate-400">Utility bill, Bank statement, Rental agreement (up to 3 months old)</p>
                      <ImageUploadField
                        value={addressProofUrl}
                        onChange={setAddressProofUrl}
                        onDeleteUrl={setAddressProofDeleteUrl}
                        placeholder="Paste image URL of your address proof..."
                      />
                    </label>
                  </>
                )}
                {mode === "register" && registerSection === "policies" && (
                  <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-semibold text-slate-700">Vendor policy checklist (required)</p>
                    {DEFAULT_VENDOR_POLICY_POINTS.map((item, index) => (
                      <label key={index} className="flex items-start gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={Boolean(policyChecks[String(index)])}
                          onChange={(e) => setPolicyChecks((prev) => ({ ...prev, [String(index)]: e.target.checked }))}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowTermsModal(true)}
                      className="text-left text-sm font-semibold text-orange-700 underline underline-offset-2"
                    >
                      View full Terms & Conditions
                    </button>
                  </div>
                )}
                {mode === "register" && registerSection === "plan" && (
                  <div className="sm:col-span-2 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-800">Choose your subscription plan</p>
                        <p className="text-xs text-slate-500 mt-0.5">You can upgrade or change your plan anytime from the dashboard.</p>
                      </div>

                      {/* Billing Cycle Switcher */}
                      <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold w-fit">
                        <button
                          type="button"
                          onClick={() => setBillingCycle("MONTHLY")}
                          className={`px-3 py-1 rounded-lg transition-all ${
                            billingCycle === "MONTHLY"
                              ? "bg-white text-slate-900 shadow-sm font-extrabold"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Monthly
                        </button>
                        <button
                          type="button"
                          onClick={() => setBillingCycle("QUARTERLY")}
                          className={`px-3 py-1 rounded-lg transition-all flex items-center gap-1 ${
                            billingCycle === "QUARTERLY"
                              ? "bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-sm font-extrabold"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <span>Quarterly (3 Mo)</span>
                          <span className="text-[9px] bg-white text-orange-600 px-1 py-0.2 rounded-full font-black">
                            🎁 OFFER
                          </span>
                        </button>
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {["TRIAL", "STARTER", "GROWTH", "BUSINESS"].map((planName) => {
                        const meta = PLAN_META[planName];
                        const isSelected = selectedPlan === planName;
                        const pricing = getPlanPricing(planName, billingCycle);
                        const isComplimentaryEligible = billingCycle === "QUARTERLY" && (planName === "GROWTH" || planName === "BUSINESS");

                        return (
                          <label
                            key={planName}
                            className={`relative flex cursor-pointer flex-col rounded-2xl border-2 p-4 pt-5 transition-all ${
                              isSelected
                                ? "border-orange-500 bg-orange-50/80 shadow-md ring-2 ring-orange-200"
                                : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm"
                            }`}
                          >
                            <input
                              type="radio"
                              name="plan"
                              value={planName}
                              checked={isSelected}
                              onChange={() => setSelectedPlan(planName)}
                              className="sr-only"
                            />
                            {isComplimentaryEligible ? (
                              <span
                                className="absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 text-[9px] font-black text-white shadow-sm whitespace-nowrap"
                                style={{ background: "linear-gradient(135deg,#ff751f,#ff4500)" }}
                              >
                                🎁 COMPLIMENTARY OFFER UNLOCKED
                              </span>
                            ) : meta.popular ? (
                              <span
                                className="absolute -top-2.5 left-4 rounded-full px-2.5 py-0.5 text-[9px] font-black text-white shadow-sm whitespace-nowrap"
                                style={{ background: "linear-gradient(135deg,#ff751f,#ff4500)" }}
                              >
                                ✦ RECOMMENDED
                              </span>
                            ) : null}
                            {/* Header row */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-col">
                                <span className={`text-sm font-black tracking-tight ${planName === "TRIAL" ? "text-slate-900" : "uppercase tracking-wider text-slate-900"}`}>
                                  {meta.displayName}
                                </span>
                                <span className="text-[11px] text-slate-500 mt-0.5">{meta.subtitle}</span>
                              </div>
                              <div className="flex flex-col items-end shrink-0 pr-5">
                                <div className="flex items-baseline gap-1.5">
                                  <span
                                    className="text-base font-black"
                                    style={{ color: meta.color }}
                                  >
                                    {pricing.displayPrice}
                                  </span>
                                  {pricing.isPaid ? (
                                    <span className="text-xs font-semibold line-through text-slate-400">
                                      {pricing.displayOriginal}
                                    </span>
                                  ) : (
                                    <span className="text-[11px] font-semibold text-slate-400">
                                      {pricing.displayCycle}
                                    </span>
                                  )}
                                </div>
                                {pricing.isPaid ? (
                                  <span className="text-[10px] font-medium text-slate-500 text-right">
                                    + 18% GST {billingCycle === "QUARTERLY" ? "/3 Months" : "/Monthly"} ({pricing.totalWithGstText})
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-semibold text-emerald-600">
                                    No card required
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Handling charge note (matches LandingPage) */}
                            {pricing.isPaid && (
                              <p
                                className="mt-2 w-fit rounded-lg px-2.5 py-1 text-[10px] font-semibold"
                                style={{ background: "rgba(255,117,31,0.08)", color: "#ff751f" }}
                              >
                                3% platform payment handling charges
                              </p>
                            )}

                            {/* Quarterly per-month breakdown */}
                            {billingCycle === "QUARTERLY" && pricing.isPaid && (
                              <div className="mt-1.5 flex items-center justify-between rounded-lg bg-orange-100/60 px-2 py-1 text-[10px] text-orange-950 font-medium">
                                <span>Billed quarterly (3 mo)</span>
                                <span className="font-bold text-orange-700">{pricing.perMonthPrice} effective</span>
                              </div>
                            )}

                            {/* Complimentary Offer Callout */}
                            {isComplimentaryEligible && (
                              <div className="mt-2.5 rounded-xl p-2.5 bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/5 border border-orange-300 text-[11px] shadow-xs">
                                <span className="font-bold text-orange-700">🎉 Includes Complimentary Offer:</span>{" "}
                                <div className="mt-0.5 text-slate-600 font-medium text-[11px] leading-tight space-y-0.5">
                                  <div>• 2 Co-branding Reels on ZENSOS Instagram</div>
                                  <div>• ₹500 worth Meta Ad Campaign Boost</div>
                                </div>
                              </div>
                            )}

                            {/* Features */}
                            <ul className="mt-3 space-y-1">
                              {meta.features.map((f) => (
                                <li key={f} className="flex items-center gap-1.5 text-[11px] text-slate-600">
                                  <span
                                    className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-bold text-white"
                                    style={{ background: meta.color }}
                                  >
                                    ✓
                                  </span>
                                  {f}
                                </li>
                              ))}
                            </ul>

                            {/* Extra features (Business plan) */}
                            {meta.extraFeatures && meta.extraFeatures.length > 0 && (
                              <ul className="mt-2 space-y-1 border-t border-slate-200/70 pt-2">
                                {meta.extraFeatures.map((f) => (
                                  <li key={f} className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                                    <span
                                      className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-bold text-white"
                                      style={{ background: meta.color }}
                                    >
                                      ✓
                                    </span>
                                    {f}
                                  </li>
                                ))}
                              </ul>
                            )}

                            {/* Add On Feature (matches LandingPage) */}
                            {meta.addOnFeature && (
                              <div
                                className="mt-2.5 rounded-xl border p-2.5"
                                style={{
                                  background: "rgba(255,117,31,0.05)",
                                  borderColor: "rgba(255,117,31,0.2)",
                                }}
                              >
                                <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                  <span
                                    className="shrink-0 rounded-full px-2 py-0.5 text-[8px] font-black uppercase text-white shadow-sm"
                                    style={{ background: "linear-gradient(135deg,#ff751f,#ff4500)" }}
                                  >
                                    Add On Feature
                                  </span>
                                  <span className="text-[11px] font-bold leading-snug text-slate-900">
                                    {meta.addOnFeature.title}
                                  </span>
                                </div>
                                <p className="text-[10px] leading-relaxed text-slate-600">
                                  {meta.addOnFeature.subtitle}
                                </p>
                              </div>
                            )}

                            {/* Selected check */}
                            {isSelected && (
                              <div className="absolute top-3 right-3 flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-white">
                                <AppIcon name="check" className="text-[10px]" />
                              </div>
                            )}
                          </label>
                        );
                      })}
                    </div>
                    {/* Payment info banner for paid plans */}
                    {isPaidPlan && (() => {
                      const currentPricing = getPlanPricing(selectedPlan, billingCycle);
                      return (
                        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4">
                          <span className="mt-0.5 text-xl">💳</span>
                          <div className="space-y-1">
                            <p className="text-xs font-bold text-amber-900">
                              Payment required to activate — {currentPricing.cycleLabel}
                            </p>
                            <p className="text-xs text-amber-800 leading-relaxed">
                              After OTP verification, a secure Razorpay checkout will open to complete your{" "}
                              <strong>{selectedPlan}</strong> plan payment: <strong>{currentPricing.displayPrice}</strong> {currentPricing.displayCycle} + 18% GST ={" "}
                              <strong>{currentPricing.totalWithGstText}</strong> ({billingCycle === "QUARTERLY" ? "3 months upfront" : "1 month"}). Your store will be created immediately once payment is confirmed.
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                    <p className="text-[10px] text-slate-400 text-center">Secure payments powered by Razorpay · +18% GST applicable on paid plans</p>
                  </div>
                )}

                {mode === "register" ? (
                  <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row">
                    <Button
                      type="button"
                      variant="secondary"
                      fullWidth
                      disabled={submitting || isFirstRegisterSection}
                      onClick={() => goToRegisterSection(registerSectionIndex - 1)}
                    >
                      {"<- Back"}
                    </Button>
                    <Button
                      type="submit"
                      disabled={submitting || (isLastRegisterSection && !canSendOtp)}
                      loading={submitting}
                      fullWidth
                      variant="brand"
                    >
                      {isLastRegisterSection
                        ? isPaidPlan
                          ? <><AppIcon name="payments" className="text-[16px]" /> Send OTP &amp; Pay {getPlanPricing(selectedPlan, billingCycle).totalWithGstText} -&gt;</>  
                          : "Send OTP ->"
                        : "Continue ->"}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="submit"
                    disabled={submitting || !canSendOtp}
                    loading={submitting}
                    fullWidth
                    variant="brand"
                  >
                    Send OTP
                  </Button>
                )}
              </form>
            </>
          )}

          {/* ── Step 2: OTP Verification ── */}
          {step === "otp" && (
            <>
              <h2 className="font-heading text-2xl font-bold text-slate-900">Verify OTP</h2>
              <p className="mt-1.5 text-sm text-slate-500">
                Enter the 6-digit code sent to{" "}
                <span className="font-semibold text-slate-700">{email.trim()}</span>.
              </p>
              {/* Paid-plan payment reminder */}
              {mode === "register" && isPaidPlan && !paymentProcessing && (() => {
                const currentPricing = getPlanPricing(selectedPlan, billingCycle);
                return (
                  <div className="mt-3 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                    <span className="mt-0.5 text-base">💳</span>
                    <div>
                      <p className="text-xs font-bold text-amber-800">Payment step next ({currentPricing.cycleLabel})</p>
                      <p className="text-[11px] text-amber-700 mt-0.5">
                        After you verify the OTP, a secure Razorpay checkout will open for your{" "}
                        <strong>{selectedPlan}</strong> plan: <strong>{currentPricing.displayPrice}</strong> {currentPricing.displayCycle} + 18% GST (Total: <strong>{currentPricing.totalWithGstText}</strong>).
                      </p>
                    </div>
                  </div>
                );
              })()}
              {/* Payment in progress overlay info */}
              {paymentProcessing && (
                <div className="mt-3 flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3">
                  <span className="mt-0.5 animate-spin text-base">⏳</span>
                  <div>
                    <p className="text-xs font-bold text-orange-800">Payment in progress</p>
                    <p className="text-[11px] text-orange-700 mt-0.5">
                      Complete the payment in the Razorpay window to activate your store.
                    </p>
                  </div>
                </div>
              )}
              {info && (
                <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
                  {info}
                </p>
              )}
              <form className="mt-5 space-y-4" onSubmit={handleVerifyOtp}>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">6-digit OTP *</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-center text-2xl font-bold tracking-[0.3em] text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="------"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                    required
                    autoFocus
                    disabled={paymentProcessing}
                  />
                  {otpError && <span className="text-xs text-rose-600">{otpError}</span>}
                </label>

                <Button
                  type="submit"
                  disabled={submitting || !canVerifyOtp || paymentProcessing}
                  loading={submitting || paymentProcessing}
                  fullWidth
                  variant="brand"
                >
                  {mode === "register"
                    ? isPaidPlan
                      ? <><AppIcon name="payments" className="text-[16px]" /> Verify &amp; Pay {getPlanPricing(selectedPlan, billingCycle).totalWithGstText}</>
                      : <><AppIcon name="check" className="text-[10px]" /> Verify &amp; Create Store</>
                    : "Verify OTP"}
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  disabled={paymentProcessing}
                  onClick={() => {
                    setStep("contact");
                    setError("");
                    setInfo("");
                    setOtp("");
                    setPaymentProcessing(false);
                  }}
                >
                  {"<- Back"}
                </Button>
              </form>
            </>
          )}

          {/* ── Step 3 (Login mode only): Complete Profile for new users ── */}
          {step === "profile" && (
            <>
              <h2 className="font-heading text-2xl font-bold text-slate-900">
                Complete Your Profile
              </h2>
              {info && (
                <p className="mt-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-700">
                  {info}
                </p>
              )}
              <form className="mt-5 grid gap-3 sm:grid-cols-2" onSubmit={handleRegister}>
                {/* Business name */}
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">Business name *</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="Star Astro Academy"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    required
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">Business category *</span>
                  <select
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value as BusinessCategoryOption)}
                    required
                  >
                    {BUSINESS_CATEGORY_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </label>
                {businessCategory === "Other" && (
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-sm font-semibold text-slate-700">Enter business category *</span>
                    <input
                      className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                      value={businessCategoryOther}
                      onChange={(e) => setBusinessCategoryOther(e.target.value)}
                      placeholder="Type your business category"
                      required
                    />
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Business email</span>
                  <input
                    type="email"
                    className="w-full rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 outline-none"
                    value={email}
                    readOnly
                  />
                  <span className="text-xs text-slate-400">This email will be used for login and account verification.</span>
                </label>
                {/* UPI ID */}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">UPI ID</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="seller@okaxis"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Account holder name</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="Name as per bank account"
                    value={bankAccountName}
                    onChange={(e) => setBankAccountName(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Bank name</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="HDFC Bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Account number</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="123456789012"
                    value={bankAccountNumber}
                    onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ""))}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">IFSC code</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm uppercase outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="HDFC0001234"
                    value={bankIfsc}
                    onChange={(e) => setBankIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))}
                  />
                </label>
                <AddressFields
                  value={businessAddress}
                  onChange={setBusinessAddress}
                  inputClassName="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                  required
                />
                {/* GST */}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">GST number (optional)</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="22AAAAA0000A1Z5"
                    value={businessGST}
                    onChange={(e) => setBusinessGST(e.target.value)}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">PAN number *</span>
                  <input
                    className={`w-full rounded-xl border px-3 py-2.5 text-sm uppercase outline-none transition focus:ring-2 ${pan && panError
                      ? "border-rose-300 focus:border-rose-400 focus:ring-rose-50"
                      : "border-slate-200 focus:border-orange-500 focus:ring-orange-50"
                      }`}
                    placeholder="ABCDE1234F"
                    maxLength={10}
                    value={pan}
                    onChange={(e) => setPan(normalizePan(e.target.value))}
                    required
                  />
                  {panError && pan ? <span className="text-xs text-rose-600">{panError}</span> : null}
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">PAN holder legal name *</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="Name exactly as on PAN"
                    value={panHolderName}
                    onChange={(e) => setPanHolderName(e.target.value)}
                    required
                  />
                </label>
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-sm font-semibold text-slate-700">PAN document *</span>
                  <ImageUploadField
                    value={panDocumentUrl}
                    onChange={setPanDocumentUrl}
                    onDeleteUrl={setPanDocumentDeleteUrl}
                    placeholder="Paste image URL of your PAN card..."
                  />
                </label>
                {/* Business Logo */}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Business logo URL</span>
                  <input
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50"
                    placeholder="https://..."
                    value={businessLogo}
                    onChange={(e) => setBusinessLogo(e.target.value)}
                  />
                </label>
                {/* WhatsApp */}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">WhatsApp number</span>
                  <div className="grid grid-cols-[80px_1fr] gap-2">
                    <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" value={whatsappNumber.countryCode} readOnly disabled placeholder="+91" />
                    <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" placeholder="9876543210" value={whatsappNumber.number} onChange={(e) => setWhatsappNumber((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))} />
                  </div>
                </label>
                {/* Call number */}
                <label className="block space-y-1">
                  <span className="text-sm font-semibold text-slate-700">Call number</span>
                  <div className="grid grid-cols-[80px_1fr] gap-2">
                    <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" value={callNumber.countryCode} readOnly disabled placeholder="+91" />
                    <input className="min-w-0 rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-50" placeholder="9876543210" value={callNumber.number} onChange={(e) => setCallNumber((prev) => ({ ...prev, number: e.target.value.replace(/\D/g, "").slice(0, 15) }))} />
                  </div>
                </label>
                <div className="sm:col-span-2 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-sm font-semibold text-slate-700">Vendor policy checklist (required)</p>
                  {DEFAULT_VENDOR_POLICY_POINTS.map((item, index) => (
                    <label key={index} className="flex items-start gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={Boolean(policyChecks[String(index)])}
                        onChange={(e) => setPolicyChecks((prev) => ({ ...prev, [String(index)]: e.target.checked }))}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500"
                      />
                      <span>{item}</span>
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowTermsModal(true)}
                    className="text-left text-sm font-semibold text-orange-700 underline underline-offset-2"
                  >
                    View full Terms & Conditions
                  </button>
                </div>

                {businessNameError && <span className="text-xs text-rose-600 sm:col-span-2">{businessNameError}</span>}
                <Button
                  type="submit"
                  disabled={submitting || !canCompleteProfile}
                  loading={submitting}
                  fullWidth
                  variant="brand"
                  className="sm:col-span-2"
                >
                  <AppIcon name="register" className="text-[10px]" /> Complete Setup & Go to Dashboard
                </Button>
              </form>
            </>
          )}
        </section>
      </main>
      <footer className="px-3 pb-2 text-center text-xs text-slate-400 sm:px-4">
        <span className="inline-flex flex-wrap items-center justify-center gap-2 text-slate-500">
          <ZensosLogo size="sm" alt="ZENSOS" />
          <span className="font-semibold">Your Store. Your Link. Your Sales.</span>
        </span>
      </footer>
      {showTermsModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 px-3 py-3 backdrop-blur-[2px] sm:items-center sm:px-4 sm:py-6">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-hidden rounded-3xl border border-white/70 bg-white shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-4 sm:px-5">
              <h3 className="font-heading text-xl font-bold text-slate-900">Terms & Conditions</h3>
              <button
                type="button"
                onClick={() => setShowTermsModal(false)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <div className="max-h-[calc(90vh-88px)] overflow-y-auto px-4 py-4 sm:px-5">
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">Vendor Policy Checklist</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-slate-700">
                    {DEFAULT_VENDOR_POLICY_POINTS.map((point, index) => (
                      <li key={index}>{point}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-500">General Terms & Conditions</p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-700">
                    {DEFAULT_POLICY_CONTENT.termsAndConditions}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

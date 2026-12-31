const Seller = require("../models/Seller");

function isSocialCrawler(userAgent = "") {
  return /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|linkedinbot|slackbot|discordbot|bingbot|googlebot|pinterest|skypeuripreview/i.test(
    userAgent
  );
}

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderStorePreviewHtml(seller) {
  const storeName = seller.businessName ? String(seller.businessName).trim() : "Online Store";
  const storeUrl = `https://www.zensos.in/store/${seller.slug}`;

  let imageUrl = String(
    seller.favicon ||
      seller.businessLogo ||
      seller.banners?.[0]?.imageUrl ||
      seller.profileImageUrl ||
      "https://www.zensos.in/zensos-logo.png"
  ).trim();
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    imageUrl = `https://www.zensos.in${imageUrl.startsWith("/") ? "" : "/"}${imageUrl}`;
  }

  const safeTitle = escapeHtml(storeName);
  const safeImage = escapeHtml(imageUrl);
  const safeUrl = escapeHtml(storeUrl);
  const safeName = escapeHtml(storeName);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${safeTitle}</title>
  <link rel="icon" href="${safeImage}">
  <link rel="apple-touch-icon" href="${safeImage}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="theme-color" content="#ff751f">

  <!-- Open Graph / WhatsApp / Facebook -->
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${safeName}">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:image" content="${safeImage}">
  <meta property="og:image:secure_url" content="${safeImage}">
  <meta property="og:url" content="${safeUrl}">

  <!-- Twitter -->
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:image" content="${safeImage}">

  <meta http-equiv="refresh" content="0;url=${safeUrl}">
</head>
<body style="font-family:sans-serif;padding:24px;text-align:center;color:#334155;">
  <h2>${safeTitle}</h2>
  <p><a href="${safeUrl}" style="color:#ff751f;font-weight:bold;">Click here if not redirected automatically</a></p>
  <script>window.location.href = "${storeUrl}";</script>
</body>
</html>`;
}

module.exports = {
  isSocialCrawler,
  renderStorePreviewHtml,
};

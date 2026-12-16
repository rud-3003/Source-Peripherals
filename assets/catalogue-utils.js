"use strict";
window.SPProducts = (() => {
  const unique = values => [...new Set(values.map(v => typeof v === "string" ? v.trim() : "").filter(Boolean))];
  const lines = value => Array.isArray(value) ? unique(value) : unique(String(value || "").split(/\r?\n|\|/));
  // Older published products only have image. An explicit images array (even empty) takes precedence.
  const photoURLs = value => {
    if (Array.isArray(value)) return unique(value);
    if (typeof value !== "string" || !value.trim()) return [];
    // Accept legacy JSON-encoded arrays and newline-separated links without splitting URL query strings.
    if (value.trim().startsWith("[")) {
      try { const parsed = JSON.parse(value); if (Array.isArray(parsed)) return unique(parsed); } catch {}
    }
    return unique(value.split(/\r?\n/));
  };
  const images = product => {
    if (Array.isArray(product.images)) return unique(product.images);
    return photoURLs(product.images).length ? photoURLs(product.images) : photoURLs(product.image);
  };
  const specs = product => lines(product.specs);
  // Tags are comma-separated in Excel and stored as arrays in catalogue JSON.
  const tagKey = value => String(value ?? "").trim().toLowerCase();
  const tags = product => {
    const seen = new Set(), result = [];
    const raw = Array.isArray(product.tags) ? product.tags : [product.tags];
    for(const value of raw){
      if(typeof value !== "string")continue;
      for(const part of value.split(",")){
        const label=part.trim(),key=tagKey(label);
        if(key&&!seen.has(key)){seen.add(key);result.push(label);}
      }
    }
    return result;
  };
  const validImageURL = value => {
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
    catch { return false; }
  };
  const imageFields = values => ({ images: unique(values), image: unique(values)[0] || "" });
  // Legacy products without a stock flag are treated as available.
  const outOfStock = product => product.outOfStock === true;
  const parseOutOfStock = value => {
    const raw=String(value??"").trim().toLowerCase();
    if(raw==="true"||raw==="1")return true;
    if(raw==="false"||raw==="0"||raw==="")return false;
    throw Error("Out of Stock must be TRUE or FALSE (or 1 or 0).");
  };
  // Missing prices are optional; zero is a valid price, not an empty value.
  const parsePrice = (value, label) => {
    if (value == null || String(value).trim() === "") return null;
    const raw = String(value).trim();
    if (!/^\d+(?:\.\d{1,2})?$/.test(raw) || !Number.isFinite(Number(raw)) || Number(raw) > Number.MAX_SAFE_INTEGER / 100)
      throw Error(label + " must be a non-negative INR amount with up to two decimal places.");
    return Number(raw);
  };
  const priceFields = product => ({ mrp: parsePrice(product.mrp, "MRP"), ourPrice: parsePrice(product.ourPrice, "Our Price") });
  const formatPrice = (value) => {
    try {
      const amount = parsePrice(value, "Price");
      return amount === null ? null : new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}).format(amount);
    } catch { return null; }
  };
  return { unique, lines, images, specs, tags, tagKey, validImageURL, imageFields, outOfStock, parseOutOfStock, priceFields, formatPrice };
})();

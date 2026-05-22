import json
import sys
from playwright.sync_api import sync_playwright


def first_non_empty(values):
    for value in values:
        text = str(value or "").strip()
        if text:
            return text
    return ""


def normalize_image_url(url):
    value = str(url or "").strip()
    if not value:
        return ""
    if value.startswith("//"):
        return f"https:{value}"
    if value.startswith("/"):
        return f"https://{value.lstrip('/')}"
    return value


def main():
    product_url = sys.argv[1] if len(sys.argv) > 1 else ""
    if not product_url:
        print(json.dumps({"ok": False, "error": "missing product url"}, ensure_ascii=False))
        return

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 1440, "height": 1200})
        page.goto(product_url, wait_until="domcontentloaded", timeout=45000)
        page.wait_for_timeout(3500)

        result = page.evaluate(
            r"""
            () => {
              const pickText = (selectors) => {
                for (const selector of selectors) {
                  const node = document.querySelector(selector);
                  const text = node && node.textContent ? node.textContent.trim() : "";
                  if (text) return text;
                }
                return "";
              };

              const collectImages = () => {
                const values = [];
                const push = (raw) => {
                  const value = String(raw || "").trim();
                  if (!value) return;
                  if (!/360buyimg|jdcdn|jfs/i.test(value)) return;
                  values.push(value);
                };

                document.querySelectorAll("img").forEach((img) => {
                  push(img.currentSrc);
                  push(img.src);
                  push(img.getAttribute("data-origin"));
                  push(img.getAttribute("data-lazy-img"));
                  push(img.getAttribute("source-data-lazy-img"));
                });

                const meta = document.querySelector('meta[property="og:image"], meta[name="og:image"], meta[name="twitter:image"]');
                if (meta) push(meta.getAttribute("content"));

                return values;
              };

              const title = document.title || "";
              const price = pickText([
                ".p-price .price",
                ".p-price strong",
                ".price",
                "[class*=price] .price",
                ".price-wrap .price"
              ]).replace(/[^\d.]/g, "");

              return {
                ok: true,
                title,
                price,
                images: collectImages(),
                pageUrl: location.href
              };
            }
            """
        )

        browser.close()

    images = result.get("images") or []
    image_url = normalize_image_url(first_non_empty(images))
    payload = {
        "ok": bool(image_url or result.get("price")),
        "title": result.get("title", ""),
        "price": result.get("price", ""),
        "imageUrl": image_url,
        "pageUrl": result.get("pageUrl", product_url),
    }
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))

# custom vibe-coded Amazon scraper cuz why not? :)

from __future__ import annotations

import argparse
import json
import logging
import random
import re
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urlencode, urljoin

import requests
from bs4 import BeautifulSoup, Tag

logger = logging.getLogger(__name__)

BASE_URL = "https://www.amazon.com"

DEFAULT_USER_AGENTS: tuple[str, ...] = (
    (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/121.0.0.0 Safari/537.36"
    ),
    (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/122.0.0.0 Safari/537.36"
    ),
    (
        "Mozilla/5.0 (X11; Linux x86_64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/121.0.0.0 Safari/537.36"
    ),
)

DEFAULT_HEADERS: dict[str, str] = {
    "User-Agent": DEFAULT_USER_AGENTS[0],
    "Accept-Language": "en-US,en;q=0.9",
    "Accept": (
        "text/html,application/xhtml+xml,application/xml;q=0.9,"
        "image/avif,image/webp,image/apng,*/*;q=0.8"
    ),
    "Referer": "https://www.google.com/",
    "DNT": "1",
    "Upgrade-Insecure-Requests": "1",
}

_CURRENCY_SYMBOLS: dict[str, str] = {
    "$": "USD",
    "£": "GBP",
    "€": "EUR",
    "¥": "JPY",
    "₹": "INR",
}

_ASIN_URL_RE = re.compile(r"/(?:dp|gp/product)/([A-Z0-9]{10})(?:[/?]|$)")
_RATING_RE = re.compile(r"(\d+(?:\.\d+)?)")
_REVIEWS_RE = re.compile(r"([\d,]+)")


def _select_parser() -> str:
    """Use lxml if installed, otherwise fall back to html.parser."""
    try:
        import lxml  # noqa: F401

        return "lxml"
    except ImportError:
        return "html.parser"


BS4_PARSER = _select_parser()


@dataclass
class Product:
    """Structured Amazon product record."""

    title: str | None
    price: str | None
    photo: str | None
    url: str
    rating: str | None
    asin: str | None = None
    currency: str | None = None
    reviews_count: str | None = None
    brand: str | None = None
    availability: str | None = None
    description: str | None = None
    features: list[str] = field(default_factory=list)
    categories: list[str] = field(default_factory=list)
    scraped_at: str = field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _extract_asin_from_url(url: str) -> str | None:
    match = _ASIN_URL_RE.search(url)
    return match.group(1) if match else None


def _clean_rating(raw: str | None) -> str | None:
    if not raw:
        return None
    # e.g. "4.6 out of 5 stars" -> "4.6"
    stripped = raw.replace("out of 5 stars", "").strip()
    match = _RATING_RE.search(stripped)
    return match.group(1) if match else (stripped or None)


def _infer_currency(price: str | None) -> str | None:
    if not price:
        return None
    for symbol, code in _CURRENCY_SYMBOLS.items():
        if symbol in price:
            return code
    return None


def _extract_reviews_count(raw: str | None) -> str | None:
    if not raw:
        return None
    match = _REVIEWS_RE.search(raw)
    return match.group(1).replace(",", "") if match else None


def _is_blocked_page(soup: BeautifulSoup) -> bool:
    """Detect common Amazon bot-protection / CAPTCHA responses."""
    body_text = soup.get_text(" ", strip=True)
    markers = (
        "api-services-support@amazon.com",
        "To discuss automated access to Amazon data",
        "Enter the characters you see below",
        "Sorry, we just need to make sure you're not a robot",
    )
    return any(marker in body_text for marker in markers)


def _extract_price(root: Tag | BeautifulSoup) -> str | None:
    """Prefer the main buy-box price and skip strikethrough list prices."""
    price_el = root.select_one('span.a-price[data-a-color="price"] span.a-offscreen')
    if not price_el:
        price_el = root.select_one("#corePrice_feature_div span.a-offscreen")
    if not price_el:
        for cand in root.select("span.a-offscreen"):
            parent_classes = " ".join(cand.parent.get("class", [])) if cand.parent else "" #type: ignore
            if "a-text-price" in parent_classes:
                continue
            price_el = cand
            break
    if not price_el:
        return None
    text = price_el.get_text(strip=True)
    return text or None


def _extract_photo(soup: BeautifulSoup) -> str | None:
    """Extract the primary product image URL from a product detail page."""
    img_el = soup.select_one("#landingImage") or soup.select_one("#imgBlkFront")
    if not img_el:
        return None
    hires = img_el.get("data-old-hires")
    if isinstance(hires, str) and hires.strip():
        return hires.strip()
    src = img_el.get("src")
    if isinstance(src, str) and src.strip() and not src.startswith("data:image"):
        return src.strip()
    dynamic = img_el.get("data-a-dynamic-image")
    if isinstance(dynamic, str) and dynamic.strip():
        try:
            mapping = json.loads(dynamic)
            if isinstance(mapping, dict) and mapping:
                # Keys are image URLs; values are [width, height].
                return max(
                    mapping.items(),
                    key=lambda kv: (kv[1][0] * kv[1][1]) if isinstance(kv[1], list) and len(kv[1]) == 2 else 0,
                )[0]
        except json.JSONDecodeError:
            pass
    return src.strip() if isinstance(src, str) and src.strip() else None


class AmazonScraper:
    """Low-frequency Amazon.com scraper using requests + BeautifulSoup."""

    def __init__(
        self,
        headers: dict[str, str] | None = None,
        user_agents: Iterable[str] | None = None,
        proxies: dict[str, str] | None = None,
        timeout: int = 30,
        max_retries: int = 3,
        product_delay: tuple[float, float] = (2.0, 5.0),
        page_delay: tuple[float, float] = (5.0, 10.0),
        rotate_user_agent: bool = False,
        session: requests.Session | None = None,
    ) -> None:
        self.base_headers = dict(headers or DEFAULT_HEADERS)
        self.user_agents = tuple(user_agents) if user_agents else DEFAULT_USER_AGENTS
        self.proxies = proxies
        self.timeout = timeout
        self.max_retries = max_retries
        self.product_delay = product_delay
        self.page_delay = page_delay
        self.rotate_user_agent = rotate_user_agent
        self.session = session or requests.Session()

    def _build_headers(self) -> dict[str, str]:
        hdrs = dict(self.base_headers)
        if self.rotate_user_agent and self.user_agents:
            hdrs["User-Agent"] = random.choice(self.user_agents)
        return hdrs

    def safe_get(self, url: str, max_retries: int | None = None) -> requests.Response | None:
        """HTTP GET with retry loop, exponential backoff, and random jitter."""
        retries = self.max_retries if max_retries is None else max_retries
        for attempt in range(1, retries + 1):
            try:
                resp = self.session.get(
                    url,
                    headers=self._build_headers(),
                    proxies=self.proxies,
                    timeout=self.timeout,
                )
                if resp.status_code == 200:
                    return resp
                logger.warning("HTTP %s for %s (attempt %d/%d)", resp.status_code, url, attempt, retries)
            except requests.RequestException as exc:
                logger.error("Network error on %s (attempt %d/%d): %s", url, attempt, retries, exc)

            if attempt < retries:
                sleep_time = random.uniform(2.0, 4.0) * attempt
                logger.info("Sleeping %.1fs before retry...", sleep_time)
                time.sleep(sleep_time)

        logger.error("Failed to fetch %s after %d attempts", url, retries)
        return None

    def parse_product_html(self, html: str, url: str) -> Product | None:
        """Parse an Amazon product detail page HTML string into a Product."""
        soup = BeautifulSoup(html, BS4_PARSER)
        if _is_blocked_page(soup):
            logger.warning("Bot-protection page detected for %s", url)
            return None

        title_el = soup.select_one("#productTitle")
        title = title_el.get_text(strip=True) if title_el else None

        price = _extract_price(soup)
        currency = _infer_currency(price)

        rating_el = soup.select_one("#acrPopover")
        rating_raw = rating_el.get("title") if rating_el else None
        if not rating_raw:
            alt_rating = soup.select_one("span.a-icon-alt")
            rating_raw = alt_rating.get_text(strip=True) if alt_rating else None
        rating = _clean_rating(str(rating_raw) if rating_raw else None)

        reviews_el = soup.select_one("#acrCustomerReviewText")
        reviews_count = _extract_reviews_count(
            reviews_el.get_text(strip=True) if reviews_el else None
        )

        photo = _extract_photo(soup)

        asin = _extract_asin_from_url(url)
        if not asin:
            asin_input = soup.select_one("input#ASIN")
            if asin_input and asin_input.get("value"):
                asin = str(asin_input.get("value")).strip()

        brand_el = soup.select_one("#bylineInfo")
        brand = brand_el.get_text(strip=True) if brand_el else None

        avail_el = soup.select_one("#availability span")
        availability = avail_el.get_text(strip=True) if avail_el else None

        bullet_spans = soup.select("#feature-bullets ul li span.a-list-item")
        if not bullet_spans:
            bullet_spans = soup.select("#feature-bullets ul li span")
        features = [
            text
            for span in bullet_spans
            if (text := span.get_text(" ", strip=True))
        ]

        desc_el = soup.select_one("#productDescription")
        description = desc_el.get_text(" ", strip=True) if desc_el else None
        if not description and features:
            description = " ".join(features)

        cat_els = soup.select("#wayfinding-breadcrumbs_feature_div ul li a")
        categories = [
            text
            for el in cat_els
            if (text := el.get_text(strip=True))
        ]

        return Product(
            title=title,
            price=price,
            photo=photo,
            url=url,
            rating=rating,
            asin=asin,
            currency=currency,
            reviews_count=reviews_count,
            brand=brand,
            availability=availability,
            description=description,
            features=features,
            categories=categories,
        )

    def get_product(self, url: str) -> Product | None:
        """Fetch and parse a single Amazon product page."""
        resp = self.safe_get(url)
        if not resp:
            return None
        return self.parse_product_html(resp.text, url)

    def get_product_by_asin(self, asin: str) -> Product | None:
        """Fetch and parse a single Amazon product by its 10-character ASIN."""
        clean_asin = asin.strip().upper()
        url = f"{BASE_URL}/dp/{clean_asin}"
        return self.get_product(url)

    def parse_listing_html(
        self, html: str, listing_url: str
    ) -> tuple[list[Product], str | None]:
        """Parse a search/category listing page into summary Products and next-page URL."""
        soup = BeautifulSoup(html, BS4_PARSER)
        if _is_blocked_page(soup):
            logger.warning("Bot-protection page detected on listing %s", listing_url)
            return [], None

        cards = soup.select('[data-asin][data-component-type="s-search-result"]')
        products: list[Product] = []
        seen_urls: set[str] = set()

        for card in cards:
            asin = str(card.get("data-asin", "")).strip() or None
            link_el = card.select_one(
                "a.a-link-normal.s-link-style.a-text-normal"
            ) or card.select_one("h2 a.a-link-normal")
            if not link_el or not link_el.get("href"):
                continue

            full_url = urljoin(listing_url, str(link_el.get("href")))
            if full_url in seen_urls:
                continue
            seen_urls.add(full_url)

            title = link_el.get_text(" ", strip=True) or None
            price = _extract_price(card)
            currency = _infer_currency(price)

            img_el = card.select_one("img.s-image")
            photo = str(img_el.get("src")).strip() if img_el and img_el.get("src") else None

            rating_el = card.select_one("span.a-icon-alt")
            rating = _clean_rating(rating_el.get_text(strip=True) if rating_el else None)

            reviews_el = card.select_one('a[href*="#customerReviews"] span')
            reviews_count = _extract_reviews_count(
                reviews_el.get_text(strip=True) if reviews_el else None
            )

            if not asin:
                asin = _extract_asin_from_url(full_url)

            products.append(
                Product(
                    title=title,
                    price=price,
                    photo=photo,
                    url=full_url,
                    rating=rating,
                    asin=asin,
                    currency=currency,
                    reviews_count=reviews_count,
                )
            )

        next_btn = soup.select_one("a.s-pagination-next:not(.s-pagination-disabled)")
        next_url: str | None = None
        if next_btn and next_btn.get("href"):
            next_url = urljoin(listing_url, str(next_btn.get("href")))

        return products, next_url

    def scrape_listing(
        self,
        listing_url: str,
        max_pages: int = 1,
        fetch_details: bool = True,
        max_products: int | None = None,
    ) -> list[Product]:
        """Scrape one or more listing pages and return a list of Products.

        Args:
            listing_url: Starting Amazon search or category URL.
            max_pages: Maximum number of pagination pages to visit.
            fetch_details: If True, visit each product page to populate
                ``description``, ``features``, ``brand``, ``availability``,
                ``categories``, and high-res ``photo`` (falling back to the
                listing-card data if a detail fetch fails). If False, return
                only the fields extracted directly from listing cards.
            max_products: Optional cap on the total number of products returned.
        """
        visited_urls: set[str] = set()
        results: list[Product] = []
        current_url: str | None = listing_url

        for page_idx in range(1, max_pages + 1):
            if not current_url:
                break
            logger.info("Fetching listing page %d/%d: %s", page_idx, max_pages, current_url)
            resp = self.safe_get(current_url)
            if not resp:
                break

            cards, next_url = self.parse_listing_html(resp.text, current_url)
            logger.info("Found %d candidate products on page %d", len(cards), page_idx)

            for card_product in cards:
                if max_products is not None and len(results) >= max_products:
                    return results
                if card_product.url in visited_urls:
                    continue
                visited_urls.add(card_product.url)

                if fetch_details:
                    logger.info("Fetching product detail: %s", card_product.url[:120])
                    detail = self.get_product(card_product.url)
                    if detail:
                        # Fill any missing core field from the listing card fallback.
                        if not detail.title:
                            detail.title = card_product.title
                        if not detail.price:
                            detail.price = card_product.price
                            detail.currency = detail.currency or card_product.currency
                        if not detail.photo:
                            detail.photo = card_product.photo
                        if not detail.rating:
                            detail.rating = card_product.rating
                        if not detail.reviews_count:
                            detail.reviews_count = card_product.reviews_count
                        if not detail.asin:
                            detail.asin = card_product.asin
                        results.append(detail)
                    else:
                        results.append(card_product)
                    time.sleep(random.uniform(*self.product_delay))
                else:
                    results.append(card_product)

            if page_idx >= max_pages or not next_url:
                break
            current_url = next_url
            delay = random.uniform(*self.page_delay)
            logger.info("Sleeping %.1fs before next listing page...", delay)
            time.sleep(delay)

        return results

    def search(
        self,
        keyword: str,
        max_pages: int = 1,
        fetch_details: bool = True,
        max_products: int | None = None,
    ) -> list[Product]:
        """Search amazon.com by keyword and return scraped Products."""
        search_url = f"{BASE_URL}/s?{urlencode({'k': keyword})}"
        return self.scrape_listing(
            search_url,
            max_pages=max_pages,
            fetch_details=fetch_details,
            max_products=max_products,
        )


def _normalize_payload(data: Product | dict[str, Any] | list[Product] | list[dict[str, Any]]) -> Any:
    if isinstance(data, Product):
        return data.to_dict()
    if isinstance(data, list):
        return [item.to_dict() if isinstance(item, Product) else item for item in data]
    return data


def to_json(
    data: Product | dict[str, Any] | list[Product] | list[dict[str, Any]],
    indent: int | None = 2,
) -> str:
    """Serialize a Product or list of Products to a JSON string."""
    return json.dumps(_normalize_payload(data), indent=indent, ensure_ascii=False)


def save_json(
    data: Product | dict[str, Any] | list[Product] | list[dict[str, Any]],
    filepath: str | Path = "products.json",
    indent: int | None = 2,
) -> Path:
    """Write scraped Product(s) to a UTF-8 JSON file and return its path."""
    out_path = Path(filepath)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(to_json(data, indent=indent), encoding="utf-8")
    logger.info("Saved JSON output to %s", out_path)
    return out_path


# Convenience module-level functions
def get_product(url: str, **kwargs: Any) -> Product | None:
    """Fetch a single product by URL."""
    return AmazonScraper(**kwargs).get_product(url)


def get_product_by_asin(asin: str, **kwargs: Any) -> Product | None:
    """Fetch a single product by ASIN."""
    return AmazonScraper(**kwargs).get_product_by_asin(asin)


def scrape_listing(
    listing_url: str,
    max_pages: int = 1,
    fetch_details: bool = True,
    max_products: int | None = None,
    **kwargs: Any,
) -> list[Product]:
    """Scrape a listing/search URL and return a list of Products."""
    return AmazonScraper(**kwargs).scrape_listing(
        listing_url,
        max_pages=max_pages,
        fetch_details=fetch_details,
        max_products=max_products,
    )


def search_products(
    keyword: str,
    max_pages: int = 1,
    fetch_details: bool = True,
    max_products: int | None = None,
    **kwargs: Any,
) -> list[Product]:
    """Search amazon.com by keyword and return a list of Products."""
    return AmazonScraper(**kwargs).search(
        keyword,
        max_pages=max_pages,
        fetch_details=fetch_details,
        max_products=max_products,
    )


def _build_cli_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scrape Amazon.com product data and output JSON."
    )
    target = parser.add_mutually_exclusive_group(required=True)
    target.add_argument("--asin", help="Single Amazon ASIN (e.g. B098FKXT8L)")
    target.add_argument("--url", help="Amazon product (/dp/...) or search/listing URL")
    target.add_argument("--query", "-k", help="Search keyword on amazon.com")

    parser.add_argument(
        "--max-pages",
        type=int,
        default=1,
        help="Max listing pages to paginate (default: 1)",
    )
    parser.add_argument(
        "--max-products",
        type=int,
        default=None,
        help="Optional cap on number of products to scrape from listings",
    )
    parser.add_argument(
        "--no-details",
        action="store_true",
        help="Parse listing cards only without fetching each product page",
    )
    parser.add_argument(
        "--output",
        "-o",
        default=None,
        help="Path to write JSON output (prints to stdout if omitted)",
    )
    parser.add_argument(
        "--compact",
        action="store_true",
        help="Output compact JSON without indentation",
    )
    parser.add_argument(
        "--proxy",
        default=None,
        help="Optional HTTP/HTTPS proxy URL (e.g. http://user:pass@host:port)",
    )
    parser.add_argument(
        "--retries",
        type=int,
        default=3,
        help="Max retry attempts per request (default: 3)",
    )
    parser.add_argument(
        "--rotate-ua",
        action="store_true",
        help="Rotate through built-in browser User-Agent strings",
    )
    parser.add_argument(
        "--verbose",
        "-v",
        action="store_true",
        help="Enable informational logging to stderr",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_cli_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="[%(levelname)s] %(message)s",
        stream=sys.stderr,
    )

    proxies = {"http": args.proxy, "https": args.proxy} if args.proxy else None
    scraper = AmazonScraper(
        proxies=proxies,
        max_retries=args.retries,
        rotate_user_agent=args.rotate_ua,
    )

    if args.asin:
        result: Any = scraper.get_product_by_asin(args.asin)
        if result is None:
            logger.error("Could not scrape product for ASIN %s", args.asin)
            return 1
    elif args.query:
        result = scraper.search(
            args.query,
            max_pages=args.max_pages,
            fetch_details=not args.no_details,
            max_products=args.max_products,
        )
    else:
        if "/dp/" in args.url or "/gp/product/" in args.url:
            result = scraper.get_product(args.url)
            if result is None:
                logger.error("Could not scrape product URL %s", args.url)
                return 1
        else:
            result = scraper.scrape_listing(
                args.url,
                max_pages=args.max_pages,
                fetch_details=not args.no_details,
                max_products=args.max_products,
            )

    indent = None if args.compact else 2
    if args.output:
        save_json(result, args.output, indent=indent)
    else:
        print(to_json(result, indent=indent))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
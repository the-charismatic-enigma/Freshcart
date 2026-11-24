# FreshCart product catalogue notes

## Canonical catalogue

- `products.json` is the shared 51-product catalogue used for fresh database seeding and the frontend's offline catalogue fallback.
- Product IDs, names, categories, prices, units, tags, stock values and active flags were carried over from the local SQLite export made on 24 November 2026.
- This change does not claim supplier-price verification. Prices remain the existing values and should be confirmed against the owner's current price list before a production launch.

## Product copy

All 51 descriptions have been rewritten to distinguish the produce and explain common serving or cooking uses. Copy avoids unverified claims such as organic, pesticide-free, health benefits, origin guarantees or freshness guarantees.

## Image updates

Twelve product image URLs were replaced with product-specific Unsplash images found under the Unsplash License:

- Pumpkin — https://unsplash.com/photos/orange-pumpkin-on-white-background-lQTseBMwzJ8
- Bitter Gourd — https://unsplash.com/s/photos/bitter-gourd
- Fresh Coconut — https://unsplash.com/photos/brown-round-fruit-on-white-surface-pGpu2b5La9k
- Tapioca — https://unsplash.com/photos/pile-of-freshly-harvested-cassava-roots-sixDoAtyVwo
- Colocasia — Unsplash image asset: `photo-1606757389929-2045c644233b`
- Spinach — https://unsplash.com/photos/a-close-up-of-a-bowl-of-spinach-leaves-SeE8kDG7kjw
- Fresh Bananas — https://unsplash.com/photos/bunches-of-bananas-at-a-fruit-stand-7YCm9lDFPa0
- Drumstick — https://unsplash.com/photos/drumstick-pods-in-white-sack-gV8v9NcxwDY
- Moringa Leaves — https://unsplash.com/photos/close-up-of-vibrant-green-moringa-leaves-on-branches-fz7nSSfQDZo
- Potatoes — https://unsplash.com/photos/a-pile-of-fresh-earthy-potatoes-yQlVMLwDIgY
- Cucumber — https://unsplash.com/photos/green-cucumber-lot-Ky6x9T8j128
- Green Beans — https://unsplash.com/photos/green-beans-sMl3vTujVss

## Remaining image work

The catalogue still contains two groups of reused image URLs (including tubers, gourds and leafy greens). Those entries are intentionally not marked complete: they need individually matched, licence-checked photographs before Task 04 can be closed. The Nendran Banana image remains unchanged rather than substituting a generic green-banana photo.

## Database safety

On startup, `database.js` seeds missing products from `products.json` and synchronizes only the product `description` and `image` fields for existing IDs. Existing prices, stock, category, unit, tag and active state are preserved.

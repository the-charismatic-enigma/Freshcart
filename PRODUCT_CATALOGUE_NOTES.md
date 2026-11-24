# FreshCart product catalogue notes

## Canonical catalogue

- `products.json` is the shared 51-product catalogue used for fresh database seeding and the frontend's offline catalogue fallback.
- Product IDs, names, categories, prices, units, tags, stock values and active flags were carried over from the local SQLite export made on 24 November 2026.
- This change does not claim supplier-price verification. Prices remain the existing values and should be confirmed against the owner's current price list before a production launch.

## Product copy

All 51 descriptions have been rewritten to distinguish the produce and explain common serving or cooking uses. Copy avoids unverified claims such as organic, pesticide-free, health benefits, origin guarantees or freshness guarantees.

## Image updates

Sixteen product image URLs were replaced with product-specific images from Unsplash and Wikimedia Commons. Each source and applicable license is recorded below:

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
- Ash Gourd — https://commons.wikimedia.org/wiki/File:Ash_Gourd_(Benincasa_hispida).jpg (ChiK, CC BY-SA 4.0)
- Amaranthus — https://unsplash.com/photos/vibrant-red-amaranth-plant-in-a-garden-yVaYnBKA-jo
- Fenugreek Leaves — https://commons.wikimedia.org/wiki/File:Methi_leaves.jpg (Katyare, CC BY-SA 3.0)
- Malabar Spinach — https://commons.wikimedia.org/wiki/File:Basella_alba_leaves_26052014.jpg (Joydeep, CC BY-SA 3.0)

## Remaining image work

The 51 products now have unique image URLs; no duplicate-image groups remain. The Nendran Banana image remains unchanged rather than substituting a generic green-banana photo. Wikimedia Commons images retain their creator attribution and CC BY-SA license references above.

## Price verification

Supplier prices have not been verified. Existing values are preserved and must be checked against the owner's current price list before production use.

## Database safety

On startup, `database.js` seeds missing products from `products.json` and synchronizes only the product `description` and `image` fields for existing IDs. Existing prices, stock, category, unit, tag and active state are preserved.

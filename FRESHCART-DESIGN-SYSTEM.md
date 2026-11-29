# FreshCart — Professional Customer Experience System

**Version:** 2.0  
**Date:** 2026-11-29  
**Project:** FreshCart demo by CE Technologies  
**Status:** Implemented in Task 18 v2 branch; deployment is gated by automated checks and visual verification.

## Product promise
A calm, premium, highly legible fresh-grocery discovery experience. The interface should feel considered and distinctive without slowing down the basic job: find an item, understand its unit and price, add it to the bag, and complete a clearly simulated demo checkout.

## Brand system
- **Name:** FreshCart
- **Attribution:** by CE Technologies
- **Brand line:** Fresh choices. Beautifully simple.
- **Character:** premium, fresh, confident, calm, clear, modern, approachable.
- **Design direction:** Premium Organic × Modern Luxury.
- **Principles:** freshness without childish styling; premium quality without intimidation; technology without coldness; clear shopping actions without clutter.

## Colour tokens
| Token | Value | Role |
|---|---|---|
| Forest | #123B2B | Primary brand and key actions |
| Deep forest | #0B2B1F | Deep surfaces, footer, emphasis |
| Sage | #DFE8D9 | Selected states and soft panels |
| Warm ivory | #FAF8F0 | Main page canvas |
| Paper | #FFFEFA | Cards and elevated surfaces |
| Citrus gold | #E7AD57 | Restrained accent and focus ring |
| Ink | #1D2B22 | Primary text |
| Muted | #68766B | Secondary text |
| Border | rgba(18,59,43,.12) | Dividers and outlines |

Use colour with text and shape; never use colour alone to communicate status. Preserve accessible contrast.

## Typography
- Existing type families retained: DM Sans for interface/body; Playfair Display for editorial display headings.
- Use clear hierarchy, balanced line lengths, readable body copy and tabular numerals for prices.
- Keep labels concise and avoid all-caps for long content.

## Layout and spacing
- 8-point spacing rhythm (4px micro-step).
- Radius scale: 8 / 12 / 18 / 26 / 34px.
- Comfortable touch targets, consistent card padding and clear separation between discovery, purchase and account tasks.
- Desktop uses spacious editorial composition; narrow screens prioritize content and preserve the approved single-row header.

## Screen system
1. **Storefront shell:** compact brand header, direct search/bag actions, clear section navigation.
2. **Discovery hero:** confident editorial message, one primary CTA, one secondary path, useful reassurance.
3. **Category discovery:** image-led cards with legible labels and sufficient contrast.
4. **Catalogue:** filter/search toolbar, predictable product cards, unit and price hierarchy, obvious add action.
5. **Bag and checkout:** clear item/quantity/total hierarchy, visible close/back path, demo-only payment/order language.
6. **Account:** clear signed-in/guest state, consistent action cards and forms.
7. **Orders:** summary, filters, history, empty/loading/error states and explicit simulated tracking disclosure.
8. **Footer:** CE Technologies credit and unmistakable demo disclosure.

## Interaction language
- Focus-visible ring in citrus gold; visible hover and pressed states.
- Short, purposeful transitions; no motion dependency for task completion.
- Reduced-motion preference disables nonessential movement.
- Preserve existing cart, account/session, catalogue, checkout and My Orders behavior.
- Never let floating controls cover essential content or checkout actions.

## Accessibility and QA gates
- Semantic controls, labels, keyboard access, visible focus and logical navigation.
- Verify narrow phone widths (including 340px and 390px), tablet and desktop.
- Verify product search/filter, add/remove/quantity, bag total, guest and signed-in account, demo checkout, My Orders, loading/empty/error states.
- Run the existing Node regression suite and Playwright customer QA.
- Website deploy must not be described as native Android shell work. The WebView reflects website changes on reload; native changes require an APK rebuild and physical-device validation.

## Scope guardrails
- FreshCart is a demonstration project; use synthetic accounts and sample data only.
- No real customer data, real payment processing, fulfilment or delivery.
- Owner/admin files and workflows are out of scope and untouched.
- Maiven Fruits is out of scope and untouched.
- No backend/database or commerce-logic changes in this visual pass.

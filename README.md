# Source Peripherals

Responsive, enquiry-only catalogue with a password-protected online administration panel. Optional informational product prices in details only; no shopping cart, checkout or payments.

## Preview locally

From the repository root run:

    python tools/serve.py --port 8000

Visit http://localhost:8000/ for the homepage, http://localhost:8000/products for the catalogue, and http://localhost:8000/admin/ for the administration panel. The provided preview server supports refreshing clean brand/category URLs. Do not open the HTML via file:// because the catalogue uses HTTP requests.

The unconfigured website displays illustrative products stored in data/catalogue.json. The original Source Peripherals text wordmark uses fonts/SPFont.otf and the original tagline. Place the supplied font at that exact path; assets/icon.svg is the favicon. The sample catalogue includes the original site's published business contacts; cloud contact details are managed through the admin panel. The form copies an enquiry when an email is not set; when configured, it opens the visitor's email client (it does not submit to a server).

## Connect cloud catalogue (once)

1. Create a free Supabase project at https://supabase.com/dashboard.
2. Open SQL Editor, paste and run tools/supabase-setup.sql once. This creates the public catalogue, admin membership table, row-level security policies and image bucket. Then run tools/supabase-workbook-migration.sql to enable the synchronized private Excel workbook. If you already have a catalogue, run only the workbook migration (do NOT rerun the original setup). The initial cloud catalogue is empty so demo products are not published as real stock.
3. Under Authentication > Users, create an administrator account with a strong password. Disable public user sign-ups in the Auth provider settings. Do not share the password.
4. Copy the user's UUID and run the commented INSERT statement at the end of the SQL file with that UUID. Repeat for each approved administrator.
5. In assets/config.js set supabaseUrl to the project URL and supabaseKey to the project's **publishable** key (or legacy anon key). Never use a secret or service_role key in the browser.
6. Deploy the updated files. Visit /admin/ and sign in. Add brands, products, photos and contact details, then click Publish changes. The visitor catalogue reads the published data directly; pushing to GitHub is no longer necessary for each product update.

The admin login uses an in-memory session: refreshing the admin page requires signing in again. Unpublished form edits are in-memory, too. Saved drafts are published atomically with the full Excel workbook and a revision check to prevent overwriting another administrator's changes. Reload the published catalogue if a conflict occurs.

Product photos are direct public HTTPS image links, preferably from the official manufacturer with permission to use or link them. Some manufacturers block hotlinking or change URLs; check each preview and use a permitted alternative if needed. Existing links to previously uploaded Supabase images still work. The optional brand-logo upload remains supported (2 MB maximum). Do not delete old storage objects until all references are removed. Public catalogue metadata must not contain confidential information.

## Hosting

GitHub Pages: for the existing custom domain in CNAME, use Settings > Pages > Deploy from a branch, choose the repository branch containing the website and the /(root) folder. Keep .nojekyll and CNAME in the root. The homepage, products/index.html and admin/index.html are actual static files. Dynamic brand/category links use the custom 404.html fallback and the real /products/ document to restore clean URLs in the browser. No Vercel configuration is required.

An initial direct visit or refresh of an ungenerated brand/category URL has an HTTP 404 response before the browser opens /products/ and restores the clean URL. Normal in-site navigation goes directly through the real catalogue document, avoiding that initial 404. JavaScript is required, and these dynamic paths are not guaranteed to be indexed by search engines. A physical static page per route or a host with rewrite support is necessary for true HTTP 200 deep links. The implementation assumes the custom domain serves the website at its root rather than a github.io/repository subpath.

GitHub Pages is subject to usage limits for commercial businesses and sensitive transactions; review https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits before hosting a business website. Supabase free tier quotas: https://supabase.com/pricing.

## Files

- index.html: homepage (no individual product cards)
- products/index.html: shared catalogue page for all products, brands and categories
- assets/routes.js: dynamic clean-route generation and filter routing
- assets/style.css, assets/app.js: common public site styling and rendering
- 404.html and assets/pages-fallback.js: GitHub Pages dynamic route fallback
- tools/serve.py: local preview routing
- assets/config.js and assets/cloud.js: public cloud configuration and REST client
- data/catalogue.json: sample data for preview
- admin/: admin login, management and publishing
- tools/supabase-setup.sql: initial database and storage setup
- tools/supabase-workbook-migration.sql: private Excel table and atomic publication RPCs
- admin/product-workbook.js: browser-side full Excel generation and download
- CNAME: existing domain


## Product photographs and Excel bulk import

Products support an ordered `images` array (up to 20 photos). Existing products with a single `image` URL remain compatible. The first photo is the catalogue cover; details show a gallery with arrow and thumbnail controls. Product cards display specifications, while full descriptions remain in product details.

In the product editor, use one direct public HTTPS image URL per line, preferably copied from the official brand website (not the product page address). Product file uploads are no longer offered. Reorder or remove URLs with the image controls. Save and publish to make the changes public.

### Synchronized product Excel (existing and new products)

**Existing Supabase project: run tools/supabase-workbook-migration.sql once in SQL Editor before deploying the updated admin files.** It is safe to re-run and does not alter product data. The migration creates a private binary XLSX table, public.catalogue_workbook, and authenticated, membership-checked RPCs. It revokes direct catalogue updates from browser roles so older admin clients cannot publish JSON without the workbook. Public catalogue reads remain unchanged.

1. Sign in to admin. If a workbook is not present for the latest published revision, or it still uses the older single-sheet format, it is automatically generated from all existing products and saved to Supabase without changing the published catalogue.
2. Choose Download current product Excel to download the saved XLSX. It includes a worksheet for each brand, plus Instructions. Every brand sheet has Product ID, Product Name, Brand, Category, Subcategory, Tags, Model Number, Description, Specifications, MRP, Our Price, Out of Stock, and Image 1 through Image 20. Brands without products have a header-only worksheet ready for entries.
3. Edit existing rows while keeping their Product IDs. For additions, leave the Product ID blank. Do not edit the Catalogue revision field in the Instructions worksheet. Use the existing brand name or exact ID.
4. Upload the .xlsx, Validate and preview, then Apply valid additions and edits. All nonempty product worksheets are read together and checked for duplicate Product IDs and products across the workbook. Each preview entry includes the worksheet name and row number. Missing rows or worksheets do not delete products; use the existing admin removal controls.
5. Publish changes. Both the JSON catalogue and a complete regenerated workbook are saved in one database transaction. The same process applies to adding, editing or removing a single product through the admin form. The file is generated, not merely patched with new rows, so all existing products and current prices and photos are included.
6. Download a fresh workbook after each publish. Old revision copies cannot overwrite newer edits. Publish or discard pending drafts before downloading or importing. An old blank template is supported for new products only.

The workbook supports up to 5,000 products across all brand sheets, 20 photos per product and a 20 MB workbook. The Brand column is authoritative; if it is blank or omitted, the importer can use a worksheet name that uniquely matches an existing brand name or ID. Keep the Brand column for shortened or renamed Excel tabs. Worksheet column order may differ, provided the required headers are present. Older single-sheet workbooks and the generic blank template still work. Image cells must be direct public HTTPS links; embedded images are not imported. Omitted optional columns preserve existing values; a present but blank field clears it. The complete XLSX binary is stored privately in Supabase and downloaded through the administrator panel, not publicly accessible and not committed to GitHub. Existing product IDs are required to be unique. The browser uses a local XLSX parser/writer without a third-party CDN.

### Troubleshooting missing carousel controls

The gallery shows arrows and thumbnails only when the published product has at least two distinct image URLs. Open the product in admin, verify that the list shows at least two photos, click Save product, then Publish changes. Refresh the public site after deploying the latest files. Existing products can now be edited using their stable Product ID in the downloaded workbook.

To inspect the actual published data safely in Supabase SQL Editor, run this read-only query:

```sql
select p->>'name' as product_name,
       p->'images' as images,
       p->'image' as legacy_cover,
       case when jsonb_typeof(p->'images') = 'array'
            then jsonb_array_length(p->'images') end as image_count
from public.catalogue c
cross join lateral jsonb_array_elements(c.data->'products') as p
where c.id = 'main';
```

No additional image-specific schema changes or rerun of the original setup SQL is necessary. If only one URL was published, re-add the missing URLs in admin and publish; the database cannot infer missing photos.

MRP and Our Price are optional INR amounts (up to two decimals) saved in each product record as `mrp` and `ourPrice`. They are shown only in product details; blank prices are hidden. Edit them in admin or include the optional MRP and Our Price columns when importing new products. No additional price-specific database migration is needed.

## Catalogue routes

- / — company homepage, brand and category navigation; no product cards.
- /products — all published products.
- /hp, /epson, /cp-plus — example brand routes derived from brand names.
- /printers, /scanners — example category routes derived from published categories.

Routes are generated from the latest catalogue; no separate page needs to be created for each brand or category. If a slug conflicts with a fixed system route or another name, a type prefix (and, if necessary, a numeric suffix) is used. Renaming brands/categories can change their URLs. The /products page supports multiple brands, categories and tags via repeated query parameters. Dedicated brand/category pages keep their primary scope fixed. Brand selection is available via the homepage brand cards or the catalogue filter, not a duplicate shortcut row. Categories are selected through the catalogue filter, which only offers the relevant categories on brand pages. Clear filters resets only the filters within the current route. Invalid routes display a not-found message.


## Product tags

Products can have any number of optional comma-separated tags (for example, `Wi-Fi, Duplex, Colour`). Enter them in the Tags field of the admin product editor or the Tags column of either Excel workbook. Whitespace and duplicate tags are removed; matching is case-insensitive. Tag choices are derived from products matching the current brand and category. Visitors can select multiple tags, search by tags, and see product tag labels. Selections within each group match any selected value by default; Match all selected tags requires every selected tag. Clearing filters keeps the current brand/category route scope.

Tags are stored as a JSON array on each product in `public.catalogue.data.products`. Existing untagged products continue to work. No new SQL migration is required if the existing workbook migration has been installed. On admin sign-in or download, the stored workbook is automatically upgraded to include Tags at the same catalogue revision if the column is missing. Older Excel files without the Tags column preserve existing tags; a present but empty Tags cell clears them. Use Publish changes to save edited product tags and the synchronized Excel together.

## Product categories and subcategories

The Excel workbook and admin product form have separate **Category** (required) and **Subcategory** (optional) fields. The website builds the product menu and category filter hierarchy from the actual published values. No predefined list or automatic classification is used. New categories and subcategories appear when products assigned to them are published. Use consistent spelling for each category and subcategory across rows.

For example:

| Category | Subcategory |
| --- | --- |
| Laptops | Everyday Use |
| Laptops | Gaming |
| Laptops | 360 |
| Printing Solutions | Multifunction Printers |
| Projectors | Business Projector |
| Tablets | |
| Software | ERP |

Existing products retain their original Category and an empty Subcategory until edited. Download the current workbook after signing in; older synchronized workbooks are automatically regenerated to include Subcategory at the same published revision. Keep Product IDs while mapping existing products, then upload, preview, apply and publish. An omitted Subcategory column in an older workbook preserves existing values; a blank cell in a present column clears the subcategory. The blank template for new products also includes this field.

Supabase stores `category` and `subcategory` as separate string properties of each product in `public.catalogue.data.products`. Since the existing catalogue uses JSONB, no additional SQL migration is required. Publishing saves the product records and workbook together.

## Product availability

The **Out of Stock** Excel column is a boolean: `TRUE` means out of stock, and `FALSE` or blank means in stock. The importer also accepts `1` and `0`. Older workbooks that omit the column preserve existing stock flags, and older products without a flag default to in stock. The admin product editor has an Out of stock checkbox. Download the current workbook to obtain the column on every brand sheet; the stored workbook upgrades at the current revision automatically.

Publishing stores `outOfStock` as a JSON boolean in each product. No SQL migration is required. Public catalogue, brand and category pages offer All products, In stock and Out of stock under Availability. Out-of-stock products carry a visible label and remain available for enquiries.

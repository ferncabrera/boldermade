import { config, fields, collection, singleton, type BasicFormField } from '@keystatic/core';
import { MIN_PRICE_CENTS } from './src/lib/validate.ts';
import { REPOSITORY } from './src/lib/repository.ts';
import { OverviewPanel } from './src/components/Overview.ts';

/* ---------------------------------------------------------------------------
   Shared field builders
--------------------------------------------------------------------------- */

/* Money is an integer number of CAD cents, never a float: 275.00 * 100 is
   27499.999999999996 in JS, and that rounding error becomes a mispriced order.

   `min` is the lowest amount the form will accept. For a piece it is the same
   floor the publish check uses, so typing dollars by mistake (285 for $285) is
   refused on the spot instead of after Save. */
const cents = (label: string, description?: string, min = 0) =>
  fields.integer({ label, description, validation: { isRequired: true, min } });

/** A photo plus its description. Files are committed to the repo under
    `src/assets/<area>/…`, where the build resizes and re-encodes them. */
const photo = (area: string) =>
  fields.object(
    {
      image: fields.image({
        label: 'Photo',
        directory: `src/assets/${area}`,
        publicPath: `/src/assets/${area}/`,
        validation: { isRequired: true },
      }),
      alt: fields.text({
        label: 'Describe this photo',
        description:
          'For people who cannot see it, and for Google Images. e.g. "Chunky silver ring with a green boulder opal".',
        validation: { isRequired: true },
      }),
    },
    { label: 'Photo' }
  );

const photos = (area: string, label = 'Photos', min = 0) =>
  fields.array(photo(area), {
    label,
    itemLabel: (p) => p.fields.alt.value || 'Photo',
    validation: { length: { min } },
  });

/* Rich text, without the image button. A picture placed inside the text is
   saved where the site cannot serve it, so the page would show it broken and
   the publish would fail. A piece's photos go in its Photos list. */
const richText = (label: string, description?: string) =>
  fields.markdoc({ label, description, options: { image: false } });

const seo = {
  seoTitle: fields.text({ label: 'Search title', description: 'Shown in the browser tab and on Google.' }),
  seoDescription: fields.text({
    label: 'Search description',
    description: 'One or two sentences shown under the title on Google.',
    multiline: true,
  }),
};

const qa = fields.object(
  {
    question: fields.text({ label: 'Question', validation: { isRequired: true } }),
    answer: fields.text({ label: 'Answer', multiline: true, validation: { isRequired: true } }),
  },
  { label: 'Question' }
);

/** Ticked while the wording has not been signed off. Shows a banner on the
    page and a warning in `npm run preflight`. */
const draftFlag = fields.checkbox({
  label: 'Still a draft',
  description: 'Untick once you are happy with the wording. While ticked, the page shows a "Draft" banner.',
  defaultValue: true,
});

/* A variant is the unit that has a price and a stock level. Most pieces have
   one; made-to-order rings priced by size have one per size. */
const variant = fields.object(
  {
    size: fields.text({ label: 'Ring size', description: 'Only for "price varies per size". Otherwise leave blank.' }),
    price: cents('Price (cents)', 'In cents, with no decimal point: 29000 is $290.00.', MIN_PRICE_CENTS),
    salePrice: fields.integer({
      label: 'Sale price (cents)',
      description:
        'In cents, like the price, and lower than it. Leave EMPTY when not on sale. There is no separate on/off switch.',
      validation: { isRequired: false, min: 1 },
    }),
    stock: fields.text({
      label: 'Stock',
      description: '"unlimited" if you can remake it, or a whole number. 0 shows the piece as Sold.',
      defaultValue: 'unlimited',
      validation: {
        isRequired: true,
        // The same rule as the publish check (src/lib/validate.ts).
        pattern: { regex: /^\s*(unlimited|\d+)\s*$/i, message: 'Type unlimited, or a whole number such as 1 or 0.' },
      },
    }),
  },
  { label: 'Price & stock' }
);

/* The "Overview" page: the shop's numbers and links, not content. A field is
   the one place Keystatic lets a site put its own interface, so this is a
   field that shows a panel, holds no value and writes nothing to its file. */
const overviewPanel: BasicFormField<null> = {
  kind: 'form',
  Input: OverviewPanel,
  defaultValue: () => null,
  parse: () => null,
  serialize: () => ({ value: undefined }),
  validate: () => null,
  reader: { parse: () => null },
};

/* ---------------------------------------------------------------------------
   Config
--------------------------------------------------------------------------- */

export default config({
  // In `npm run dev` the editor works on the files in this checkout. On a
  // deployed site it signs in with GitHub and every Save is a commit to that
  // site's own branch (main for the shop, staging for staging; the editor is
  // held to it by src/lib/editor-branch.ts), which the publish workflow then
  // checks, builds and deploys.
  storage:
    process.env.NODE_ENV === 'development'
      ? { kind: 'local' }
      : { kind: 'github', repo: REPOSITORY },

  ui: {
    brand: { name: 'bolder' },
    navigation: {
      Overview: ['overview'],
      Shop: ['products', 'collections', 'shipping'],
      Pages: ['home', 'shop', 'about', 'customs', 'contact', 'sizing'],
      Policies: ['shippingPolicy', 'returnsPolicy', 'privacyPolicy'],
      Site: ['site'],
    },
  },

  collections: {
    products: collection({
      label: 'Pieces',
      slugField: 'title',
      path: 'content/products/*',
      format: { contentField: 'description' },
      columns: ['title', 'status'],
      entryLayout: 'content',
      // The "Preview" button on a piece: its listing as customers will see it,
      // draft or not, built from the last Save (src/pages/shop/preview).
      previewUrl: '/shop/preview/{slug}',
      schema: {
        title: fields.slug({
          name: { label: 'Name', validation: { isRequired: true } },
          slug: {
            label: 'Web address',
            description:
              'Appears at /shop/p/<this>. Sold pieces keep their page, so a repeat name needs a suffix, e.g. opal-shark-sz-10-2.',
          },
        }),

        status: fields.select({
          label: 'Status',
          options: [
            { label: 'Published', value: 'published' },
            { label: 'Draft (hidden from the site)', value: 'draft' },
          ],
          defaultValue: 'draft',
        }),

        collections: fields.multiRelationship({
          label: 'Collections',
          description: 'Optional. Groups the piece under a page like /shop/before-the-melt-sale.',
          collection: 'collections',
        }),

        images: photos('products', 'Photos', 1),

        sizing: fields.select({
          label: 'Sizing',
          description:
            'Fixed = one size (or no size, e.g. a pendant). Any size = made to order at one price, the customer picks. Price varies = one row per size below. Adjustable = fits a range.',
          options: [
            { label: 'Fixed size / no size', value: 'fixed' },
            { label: 'Any size (made to order, one price)', value: 'any' },
            { label: 'Price varies per size', value: 'variants' },
            { label: 'Adjustable', value: 'adjustable' },
          ],
          defaultValue: 'fixed',
        }),
        fixedSize: fields.text({ label: 'Size', description: 'For fixed-size rings, e.g. 10 or 7.25. Blank for pendants.' }),
        sizeRange: fields.text({ label: 'Adjustable range', description: 'e.g. 8-9.5' }),

        variants: fields.array(variant, {
          label: 'Pricing & stock',
          description: 'One row, unless the price varies per size.',
          itemLabel: (p) => `${p.fields.size.value || 'one size'} — $${(p.fields.price.value ?? 0) / 100}`,
          validation: { length: { min: 1 } },
        }),

        leadTime: fields.text({
          label: 'Lead time',
          description: 'Optional. Shown on the piece, e.g. "4–6 weeks". Leave blank to show nothing.',
        }),
        materials: fields.array(fields.text({ label: 'Material' }), {
          label: 'Materials',
          itemLabel: (p) => p.value ?? '',
        }),
        stone: fields.text({ label: 'Stone' }),

        description: richText('Description', 'Photos go in the Photos list, not in here.'),
        care: fields.text({ label: 'Care notes', multiline: true }),

        ...seo,

        legacySlugs: fields.array(fields.text({ label: 'Old web address' }), {
          label: 'Old Squarespace addresses',
          description: 'Each becomes a permanent redirect to this piece. Do not remove.',
          itemLabel: (p) => p.value ?? '',
        }),
      },
    }),

    collections: collection({
      label: 'Collections',
      slugField: 'title',
      path: 'content/collections/*',
      schema: {
        title: fields.slug({
          name: { label: 'Name', validation: { isRequired: true } },
          slug: { label: 'Web address', description: 'Appears at /shop/<this>.' },
        }),
        description: fields.text({ label: 'Intro', multiline: true }),
        ...seo,
      },
    }),
  },

  singletons: {
    overview: singleton({
      label: 'Numbers & links',
      path: 'content/settings/overview',
      schema: { panel: overviewPanel },
    }),

    site: singleton({
      label: 'Site details',
      path: 'content/site',
      schema: {
        logo: fields.object(
          {
            image: fields.image({ label: 'Logo', directory: 'src/assets/site', publicPath: '/src/assets/site/' }),
            alt: fields.text({ label: 'Logo description' }),
          },
          { label: 'Logo (shown beside the name in the header)' }
        ),
        footerNote: fields.text({ label: 'Footer line', multiline: true }),
        contactEmail: fields.text({ label: 'Contact email', validation: { isRequired: true } }),
        instagramUrl: fields.url({ label: 'Instagram link' }),
        instagramHandle: fields.text({ label: 'Instagram handle', description: 'e.g. @boldermade' }),
        tiktokUrl: fields.url({ label: 'TikTok link' }),
        notices: fields.array(
          fields.text({
            label: 'Notice',
            description: 'A link is written [like this](https://example.com) or [like this](/contact).',
            multiline: true,
          }),
          {
            label: 'Notices across the top of every page',
            description: 'Each is one line in the bar above the header. Remove them all to hide the bar.',
            itemLabel: (p) => p.value ?? '',
          }
        ),
      },
    }),

    home: singleton({
      label: 'Home page',
      path: 'content/pages/home',
      schema: {
        eyebrow: fields.text({ label: 'Small line above the headline' }),
        headline: fields.text({ label: 'Headline', validation: { isRequired: true } }),
        subline: fields.text({ label: 'Line under the headline' }),
        heroImage: fields.object(
          {
            image: fields.image({
              label: 'Photo',
              description: 'Optional. Leave empty to feature the first available piece instead.',
              directory: 'src/assets/home',
              publicPath: '/src/assets/home/',
            }),
            alt: fields.text({ label: 'Describe this photo' }),
          },
          { label: 'Hero photo' }
        ),
        storyHeading: fields.text({ label: 'Story heading' }),
        storyBody: fields.text({ label: 'Story text', multiline: true }),
        ...seo,
      },
    }),

    shop: singleton({
      label: 'Shop page',
      path: 'content/pages/shop',
      schema: {
        eyebrow: fields.text({ label: 'Small line above the heading' }),
        heading: fields.text({ label: 'Heading', validation: { isRequired: true } }),
        ...seo,
      },
    }),

    about: singleton({
      label: 'FAQ + About',
      path: 'content/pages/about',
      schema: {
        faqHeading: fields.text({ label: 'FAQ heading', validation: { isRequired: true } }),
        faqs: fields.array(qa, { label: 'Questions', itemLabel: (p) => p.fields.question.value || 'Question' }),
        bioHeading: fields.text({ label: 'About heading' }),
        bio: fields.text({ label: 'About text', multiline: true }),
        photos: photos('about', 'Photos'),
        reachHeading: fields.text({ label: 'Contact heading' }),
        reachBody: fields.text({ label: 'Contact line', multiline: true }),
        ...seo,
      },
    }),

    customs: singleton({
      label: 'Customs page',
      path: 'content/pages/customs',
      schema: {
        heading: fields.text({ label: 'Heading', validation: { isRequired: true } }),
        note: fields.text({ label: 'Line under the heading', description: 'e.g. *customs take 4-6 weeks from deposit to delivery' }),
        gallery: photos('customs', 'Past custom pieces'),
        notes: fields.array(qa, { label: 'Notes beside the form', itemLabel: (p) => p.fields.question.value || 'Note' }),
        ...seo,
      },
    }),

    contact: singleton({
      label: 'Contact page',
      path: 'content/pages/contact',
      schema: {
        heading: fields.text({ label: 'Heading', validation: { isRequired: true } }),
        lede: fields.text({ label: 'Line under the heading', multiline: true }),
        ...seo,
      },
    }),

    sizing: singleton({
      label: 'Ring sizing page',
      path: 'content/pages/sizing',
      format: { contentField: 'body' },
      schema: {
        draft: draftFlag,
        ...seo,
        body: richText('Text', 'The size chart itself is added automatically below this text.'),
      },
    }),

    shippingPolicy: singleton({
      label: 'Shipping policy',
      path: 'content/policies/shipping',
      format: { contentField: 'body' },
      schema: {
        draft: draftFlag,
        lede: fields.text({ label: 'Opening line', multiline: true }),
        ...seo,
        body: richText('Text', 'The rates table is added automatically from Shop → Shipping rates.'),
      },
    }),

    returnsPolicy: singleton({
      label: 'Returns policy',
      path: 'content/policies/returns',
      format: { contentField: 'body' },
      schema: {
        draft: draftFlag,
        lede: fields.text({ label: 'Opening line', multiline: true }),
        // The policy in one line, shown where the decision to buy is made. They
        // are fields rather than template text so that changing the policy and
        // changing what the shop says about it happen in the same place.
        noteOneOff: fields.text({
          label: 'One line on ready-made pieces',
          description: 'Shown on the page of every one-of-a-kind piece. Blank hides it.',
          multiline: true,
        }),
        noteMadeToOrder: fields.text({
          label: 'One line on made-to-order pieces',
          description: 'Shown on the page of every made-to-order piece. Blank hides it.',
          multiline: true,
        }),
        noteSale: fields.text({
          label: 'One line on sale pieces',
          description: 'Shown instead of the two above while a piece is on sale. Blank hides it.',
          multiline: true,
        }),
        checkoutNote: fields.text({
          label: 'One line on the payment page',
          description: 'Shown beside the Pay button. Blank hides it.',
          multiline: true,
        }),
        ...seo,
        body: richText('Text'),
      },
    }),

    privacyPolicy: singleton({
      label: 'Privacy policy',
      path: 'content/policies/privacy',
      format: { contentField: 'body' },
      schema: {
        draft: draftFlag,
        lede: fields.text({ label: 'Opening line', multiline: true }),
        ...seo,
        body: richText('Text'),
      },
    }),

    shipping: singleton({
      label: 'Shipping rates',
      path: 'content/settings/shipping',
      schema: {
        provisional: fields.checkbox({
          label: 'These options are not final yet',
          description: 'Tick while anything here is still a placeholder. Shows a note on the shipping page.',
          defaultValue: true,
        }),
        options: fields.array(
          fields.object({
            label: fields.text({
              label: 'Name',
              description: 'What the customer sees, e.g. Canada-wide, tracked',
              validation: { isRequired: true },
            }),
            countries: fields.array(fields.text({ label: 'Country code' }), {
              label: 'Countries (2-letter codes, e.g. CA, GB, AU)',
              itemLabel: (p) => p.value ?? '',
            }),
            regions: fields.array(fields.text({ label: 'Province code' }), {
              label: 'Only these provinces (e.g. ON). Leave empty for the whole country',
              itemLabel: (p) => p.value ?? '',
            }),
            perOrder: fields.integer({
              label: 'Price per order (cents)',
              description: 'e.g. 2000 = $20.00. 0 is free.',
              validation: { isRequired: true, min: 0 },
            }),
            perItem: fields.integer({
              label: 'Extra for each item (cents)',
              description: 'Usually 0.',
              defaultValue: 0,
              validation: { isRequired: true, min: 0 },
            }),
            pickup: fields.checkbox({ label: 'This is a pick-up, not a delivery', defaultValue: false }),
            note: fields.text({
              label: 'Note to the customer',
              description: 'Optional. Shown in the cart and on the payment page when they choose this.',
            }),
          }),
          {
            label: 'Shipping options',
            itemLabel: (p) => `${p.fields.label.value} — $${(p.fields.perOrder.value ?? 0) / 100}`,
            validation: { length: { min: 1 } },
          }
        ),
        byQuote: fields.array(
          fields.object({
            countries: fields.array(fields.text({ label: 'Country code' }), {
              label: 'Countries (2-letter codes)',
              itemLabel: (p) => p.value ?? '',
            }),
            note: fields.text({
              label: 'What to tell the customer',
              multiline: true,
              validation: { isRequired: true },
            }),
          }),
          {
            label: 'Places I ship to by quote only',
            description:
              'Customers there cannot check out. The cart shows them your note and a button to ask you for a shipping price.',
            itemLabel: (p) => p.fields.countries.elements.map((e) => e.value).join(', '),
          }
        ),
      },
    }),
  },
});

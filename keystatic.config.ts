import { config, fields, collection, singleton } from '@keystatic/core';

/* ---------------------------------------------------------------------------
   Shared field builders
--------------------------------------------------------------------------- */

/* Money is an integer number of CAD cents, never a float: 275.00 * 100 is
   27499.999999999996 in JS, and that rounding error becomes a mispriced order. */
const cents = (label: string, description?: string) =>
  fields.integer({ label, description, validation: { isRequired: true, min: 0 } });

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
    price: cents('Price (cents)', 'e.g. 29000 = $290.00'),
    salePrice: fields.integer({
      label: 'Sale price (cents)',
      description: 'Leave EMPTY when not on sale. There is no separate on/off switch.',
      validation: { isRequired: false, min: 0 },
    }),
    stock: fields.text({
      label: 'Stock',
      description: '"unlimited" if you can remake it, or a whole number. 0 shows the piece as Sold.',
      defaultValue: 'unlimited',
      validation: { isRequired: true },
    }),
  },
  { label: 'Price & stock' }
);

/* ---------------------------------------------------------------------------
   Config
--------------------------------------------------------------------------- */

export default config({
  // The editor runs only in `npm run dev`, against the files in this checkout.
  // Saving writes those files; publishing is an ordinary commit and push.
  storage: { kind: 'local' },

  ui: {
    brand: { name: 'bolder' },
    navigation: {
      Shop: ['products', 'collections', 'shipping'],
      Pages: ['home', 'about', 'customs', 'contact', 'sizing'],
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

        description: fields.markdoc({ label: 'Description' }),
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
        announcement: fields.text({
          label: 'Announcement bar',
          description: 'A line across the top of every page. Leave blank to hide it.',
        }),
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
        body: fields.markdoc({ label: 'Text', description: 'The size chart itself is added automatically below this text.' }),
      },
    }),

    shippingPolicy: singleton({
      label: 'Shipping policy',
      path: 'content/policies/shipping',
      format: { contentField: 'body' },
      schema: {
        lede: fields.text({ label: 'Opening line', multiline: true }),
        ...seo,
        body: fields.markdoc({ label: 'Text', description: 'The rates table is added automatically from Shop → Shipping rates.' }),
      },
    }),

    returnsPolicy: singleton({
      label: 'Returns policy',
      path: 'content/policies/returns',
      format: { contentField: 'body' },
      schema: {
        draft: draftFlag,
        lede: fields.text({ label: 'Opening line', multiline: true }),
        ...seo,
        body: fields.markdoc({ label: 'Text' }),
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
        body: fields.markdoc({ label: 'Text' }),
      },
    }),

    shipping: singleton({
      label: 'Shipping rates',
      path: 'content/settings/shipping',
      schema: {
        provisional: fields.checkbox({
          label: 'These rates are still provisional',
          description: 'Tick while the rates are placeholders. Shows a banner on the shipping page.',
          defaultValue: true,
        }),
        zones: fields.array(
          fields.object({
            label: fields.text({ label: 'Zone name', validation: { isRequired: true } }),
            countries: fields.array(fields.text({ label: 'Country code' }), {
              label: 'Countries (2-letter codes, e.g. CA, US, GB)',
              itemLabel: (p) => p.value ?? '',
            }),
            rate: cents('Rate (cents)', 'e.g. 1500 = $15.00'),
            minDays: fields.integer({ label: 'Fastest (business days)', validation: { isRequired: true, min: 1 } }),
            maxDays: fields.integer({ label: 'Slowest (business days)', validation: { isRequired: true, min: 1 } }),
          }),
          {
            label: 'Zones',
            itemLabel: (p) => `${p.fields.label.value} — $${(p.fields.rate.value ?? 0) / 100}`,
            validation: { length: { min: 1 } },
          }
        ),
      },
    }),
  },
});

/**
 * The links on the editor's "Overview" page: where each question about the
 * shop is answered, and, for Fern, where each part of it is run.
 *
 * Cloudflare's addresses use its "?to=" form, which finds the account by
 * itself, so no account number is written down here.
 */
import { REPOSITORY } from './repository.ts';

export interface AdminLink {
  label: string;
  /** What it is for, in a line. */
  note: string;
  href: string;
}

export interface LinkGroup {
  title: string;
  links: AdminLink[];
}

const GITHUB = `https://github.com/${REPOSITORY}`;
const CLOUDFLARE = 'https://dash.cloudflare.com/?to=/:account';
const SEARCH_CONSOLE = 'https://search.google.com/search-console';
const DOMAIN_PROPERTY = encodeURIComponent('sc-domain:boldermade.ca');

/** For Samantha: one place per question. */
export const SHOP_LINKS: LinkGroup[] = [
  {
    title: 'Orders and money',
    links: [
      { label: 'Stripe', note: 'What sold, your balance, and today at a glance', href: 'https://dashboard.stripe.com/dashboard' },
      { label: 'Orders', note: 'Every payment, with what was bought and where to send it. Refunds are made here', href: 'https://dashboard.stripe.com/payments' },
      { label: 'Payouts', note: 'When the money reaches your bank', href: 'https://dashboard.stripe.com/payouts' },
      { label: 'Payment links', note: 'Take payment for a custom order, or for shipping you quoted', href: 'https://dashboard.stripe.com/payment-links' },
    ],
  },
  {
    title: 'Visitors',
    links: [
      { label: 'Visitors', note: 'How many people came, from where, and which pages they looked at (Cloudflare)', href: `${CLOUDFLARE}/web-analytics` },
      { label: 'From looking to buying', note: 'How many viewed a piece, put it in a cart, and bought it (Google Analytics)', href: 'https://analytics.google.com/analytics/web/' },
      { label: 'Google searches', note: 'What people typed into Google to find you (Search Console)', href: `${SEARCH_CONSOLE}/performance/search-analytics?resource_id=${DOMAIN_PROPERTY}` },
    ],
  },
  {
    title: 'The shop',
    links: [
      { label: 'The shop', note: 'What your customers see', href: 'https://www.boldermade.ca/' },
      { label: 'Practice copy', note: 'A private copy for trying things. Nothing there reaches customers', href: 'https://staging.boldermade.ca/keystatic' },
      { label: 'Did my change publish?', note: 'A green tick beside your last save means it is live. A red cross means it was refused', href: `${GITHUB}/actions/workflows/publish.yml` },
      { label: 'Your guide', note: 'How to do each everyday job in this editor', href: `${GITHUB}/blob/main/docs/EDITING.md` },
      { label: 'Ask Claude', note: 'For anything the forms make tedious, and for undoing things', href: 'https://claude.ai/code' },
    ],
  },
];

/** For Fern: where each part of the site is run. */
export const DEVELOPER_LINKS: LinkGroup[] = [
  {
    title: 'Code and publishing',
    links: [
      { label: 'Repository', note: 'Code and content', href: GITHUB },
      { label: 'Publish runs', note: 'Every build and deploy, for both branches', href: `${GITHUB}/actions/workflows/publish.yml` },
      { label: 'Pull requests', note: 'Changes waiting to go live', href: `${GITHUB}/pulls` },
      { label: 'Branches', note: 'main is the shop; staging is the practice copy', href: `${GITHUB}/branches` },
      { label: 'Build variables', note: 'Analytics IDs and other public build settings', href: `${GITHUB}/settings/variables/actions` },
      { label: 'Deploy secrets', note: 'The Cloudflare token and account the workflow deploys with', href: `${GITHUB}/settings/secrets/actions` },
      { label: 'Who can edit', note: 'Collaborators: anyone here can save in the editor', href: `${GITHUB}/settings/access` },
      { label: 'The editor’s GitHub App', note: 'Sign-in for /keystatic: redirect addresses, client secret', href: 'https://github.com/settings/apps' },
    ],
  },
  {
    title: 'Cloudflare',
    links: [
      { label: 'Workers', note: 'boldermade (the shop) and boldermade-staging: deployments, secrets, logs', href: `${CLOUDFLARE}/workers-and-pages` },
      { label: 'DNS records', note: 'www, the bare domain, email and verification records', href: `${CLOUDFLARE}/:zone/dns/records` },
      { label: 'Rules', note: 'The redirect from boldermade.ca to www', href: `${CLOUDFLARE}/:zone/rules` },
      { label: 'Web Analytics settings', note: 'The site’s token and how the beacon is installed', href: `${CLOUDFLARE}/web-analytics` },
      { label: 'Access', note: 'Who can open staging (Zero Trust)', href: 'https://one.dash.cloudflare.com/' },
      { label: 'API tokens', note: 'The deploy token, and any read-only ones', href: 'https://dash.cloudflare.com/profile/api-tokens' },
    ],
  },
  {
    title: 'Payments and email',
    links: [
      { label: 'Stripe developers', note: 'Webhook deliveries, API keys, request logs', href: 'https://dashboard.stripe.com/workbench' },
      { label: 'Stripe webhooks', note: 'The endpoint at /api/webhook and its signing secret', href: 'https://dashboard.stripe.com/webhooks' },
      { label: 'Payment methods', note: 'Cards, wallets, Klarna. Keep delayed methods off', href: 'https://dashboard.stripe.com/settings/payment_methods' },
      { label: 'Resend', note: 'Order and form emails as sent, and the sending domain', href: 'https://resend.com/emails' },
    ],
  },
  {
    title: 'Search and the domain',
    links: [
      { label: 'Sitemaps', note: 'Search Console: the submitted sitemap and pages Google could not find', href: `${SEARCH_CONSOLE}/sitemaps?resource_id=${DOMAIN_PROPERTY}` },
      { label: 'Page indexing', note: 'Search Console: which pages are in Google, and why not', href: `${SEARCH_CONSOLE}/index?resource_id=${DOMAIN_PROPERTY}` },
      { label: 'Domain registration', note: 'boldermade.ca is registered at Squarespace. Keep it renewed', href: 'https://account.squarespace.com/domains' },
    ],
  },
  {
    title: 'This site',
    links: [
      { label: 'Deploy guide', note: 'Publishing, staging, secrets, the cutover record', href: `${GITHUB}/blob/main/docs/DEPLOY.md` },
      { label: 'Development guide', note: 'Running and changing the code', href: `${GITHUB}/blob/main/docs/DEVELOPMENT.md` },
      { label: 'The numbers above, raw', note: 'What /api/admin/overview answers for you', href: '/api/admin/overview' },
      { label: 'Sitemap', note: 'Every address the site tells search engines about', href: '/sitemap-index.xml' },
      { label: 'robots.txt', note: 'What search engines are told to leave alone', href: '/robots.txt' },
    ],
  },
];

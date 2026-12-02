/**
 * The editor's "Overview" page: how the shop is doing, and where to look for
 * more. It is shown inside Keystatic as the one field of a singleton
 * (keystatic.config.ts), which is the place Keystatic lets a site put its own
 * interface.
 *
 * The numbers come from GET /api/admin/overview (worker/admin.ts). If they
 * cannot be had, the links below them still can.
 *
 * Written without JSX so that the content model, which imports this, can also
 * be loaded by the plain-Node scripts (scripts/build-catalog.ts).
 */
import { createElement as h, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { DEVELOPER_LINKS, SHOP_LINKS, type LinkGroup } from '../lib/admin-links.ts';
import { compared, type Overview, type Period } from '../lib/shop-summary.ts';

const money = (cents: number) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const day = (seconds: number) =>
  new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' }).format(seconds * 1000);
const time = (seconds: number) =>
  new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' }).format(seconds * 1000);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/* Keystatic's own font and colours, through the variables its interface sets,
   so the panel follows the editor into dark mode. The fallbacks are for the
   day a variable is renamed: plainer, still readable. */
const CSS = `
.ov { display: grid; gap: 28px; max-width: 880px; line-height: 1.45; font-size: 14px;
  font-family: var(--kui-typography-font-family-base, system-ui, sans-serif);
  color: var(--kui-color-foreground-neutral, inherit);
  --ov-quiet: var(--kui-color-foreground-neutral-secondary, color-mix(in srgb, currentColor 70%, transparent));
  --ov-line: var(--kui-color-border-neutral, color-mix(in srgb, currentColor 16%, transparent)); }
.ov h2 { font-size: 16px; font-weight: 600; margin: 0 0 12px; }
.ov h3 { font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--ov-quiet); margin: 0 0 8px; }
.ov p { margin: 0; }
.ov-quiet { color: var(--ov-quiet); font-size: 13px; }
.ov-tiles { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
.ov-tile { border: 1px solid var(--ov-line); border-radius: 8px; padding: 14px 16px; }
.ov-figure { font-size: 26px; font-weight: 600; line-height: 1.2; margin: 2px 0 4px; font-variant-numeric: tabular-nums; }
.ov-note { border-left: 3px solid var(--ov-line); padding: 6px 12px; font-size: 13px; }
.ov-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.ov-groups { display: grid; gap: 24px; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); }
.ov-links { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.ov-links a { color: var(--kui-color-foreground-accent, inherit); font-weight: 600; text-decoration: none; }
.ov-links a:hover { text-decoration: underline; text-underline-offset: 3px; }
.ov-links span { display: block; color: var(--ov-quiet); font-size: 13px; }
.ov details { border-top: 1px solid var(--ov-line); padding-top: 16px; }
.ov summary { cursor: pointer; font-size: 16px; font-weight: 600; margin-bottom: 16px; }
`;

function Tile(props: { title: string; figure: string; children?: ReactNode }): ReactElement {
  return h('div', { className: 'ov-tile' }, h('h3', null, props.title), h('p', { className: 'ov-figure' }, props.figure), props.children);
}

function SalesTile(props: { title: string; period: Period; children?: ReactNode }): ReactElement {
  const { period } = props;
  return h(
    Tile,
    { title: props.title, figure: money(period.sales) },
    h('p', { className: 'ov-quiet' }, count(period.orders, 'order'), period.refunded ? `, ${money(period.refunded)} refunded` : ''),
    props.children
  );
}

function Links(props: { groups: LinkGroup[] }): ReactElement {
  return h(
    'div',
    { className: 'ov-groups' },
    props.groups.map((group) =>
      h(
        'section',
        { key: group.title },
        h('h3', null, group.title),
        h(
          'ul',
          { className: 'ov-links' },
          group.links.map((link) =>
            h(
              'li',
              { key: link.label },
              h('a', { href: link.href, target: '_blank', rel: 'noreferrer' }, link.label),
              h('span', null, link.note)
            )
          )
        )
      )
    )
  );
}

type Numbers = { state: 'loading' } | { state: 'unavailable'; why: string } | { state: 'ready'; overview: Overview };

function Figures(props: { numbers: Numbers }): ReactElement {
  const { numbers } = props;
  if (numbers.state === 'loading') return h('p', { className: 'ov-quiet' }, 'Fetching the numbers…');
  if (numbers.state === 'unavailable') {
    return h('p', { className: 'ov-note' }, `The numbers are not available just now: ${numbers.why} The links below still work.`);
  }

  const { shelf, payments, at } = numbers.overview;
  const tiles: ReactElement[] = [];
  let note: ReactElement | null = null;
  let orders: ReactElement | null = null;

  if (payments.connected && 'sales' in payments) {
    const { sales, balance, recent } = payments;
    const versus = compared(sales.last30.sales, sales.previous30.sales, money);
    tiles.push(
      h(SalesTile, { key: '7', title: 'Sales, last 7 days', period: sales.last7 }),
      h(SalesTile, { key: '30', title: 'Sales, last 30 days', period: sales.last30 }, versus ? h('p', { className: 'ov-quiet' }, versus) : null),
      h(
        Tile,
        { key: 'bank', title: 'On its way to your bank', figure: money(balance.pending + balance.available) },
        h('p', { className: 'ov-quiet' }, 'Paid by customers, not yet paid out to you')
      )
    );
    if (payments.test) {
      note = h('p', { className: 'ov-note' }, 'These are practice numbers: this copy of the site takes Stripe’s test payments, not real ones.');
    }
    orders = h(
      'section',
      null,
      h('h3', null, 'Latest orders'),
      recent.length
        ? h(
            'ul',
            { className: 'ov-list' },
            recent.map((order, i) =>
              h(
                'li',
                { key: i },
                `${day(order.when)} · ${money(order.total)} · `,
                order.items.map((item) => (item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name)).join(', ')
              )
            )
          )
        : h('p', { className: 'ov-quiet' }, 'No orders yet.'),
      h('p', { className: 'ov-quiet', style: { marginTop: 8 } }, 'Totals include shipping. Names and addresses are in Stripe, under Orders below.')
    );
  } else if (payments.connected) {
    note = h('p', { className: 'ov-note' }, `Sales are missing: ${payments.error} Stripe itself has them, under Orders below.`);
  } else {
    note = h('p', { className: 'ov-note' }, 'Sales are not shown here: this copy of the site has no Stripe key.');
  }

  tiles.push(
    h(
      Tile,
      { key: 'shelf', title: 'In the shop', figure: `${shelf.forSale} for sale` },
      h('p', { className: 'ov-quiet' }, `${count(shelf.oneOffsLeft, 'one-off')} left · ${shelf.sold} sold`)
    )
  );

  return h(
    'div',
    { style: { display: 'grid', gap: 14 } },
    note,
    h('div', { className: 'ov-tiles' }, tiles),
    orders,
    h('p', { className: 'ov-quiet' }, `As of ${time(at)} today, Toronto time. Reload the page for the latest.`)
  );
}

/** Keystatic renders this where the singleton's field would be. It holds no value and saves nothing. */
export function OverviewPanel(): ReactElement {
  const [numbers, setNumbers] = useState<Numbers>({ state: 'loading' });

  useEffect(() => {
    let current = true;
    (async () => {
      let next: Numbers;
      try {
        const res = await fetch('/api/admin/overview', { headers: { accept: 'application/json' } });
        const body = (await res.json()) as Overview | { error?: string };
        next =
          res.ok && 'shelf' in body
            ? { state: 'ready', overview: body }
            : { state: 'unavailable', why: ('error' in body && body.error) || 'the site did not answer.' };
      } catch {
        next = { state: 'unavailable', why: 'the site did not answer.' };
      }
      if (current) setNumbers(next);
    })();
    return () => {
      current = false;
    };
  }, []);

  return h(
    'div',
    { className: 'ov' },
    h('style', null, CSS),
    h('section', null, h('h2', null, 'How the shop is doing'), h(Figures, { numbers })),
    h('section', null, h('h2', null, 'Where to look'), h(Links, { groups: SHOP_LINKS })),
    h('details', null, h('summary', null, 'For Fern: running the site'), h(Links, { groups: DEVELOPER_LINKS }))
  );
}

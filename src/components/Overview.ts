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
import { compared, type Funnel, type Overview, type Period, type Search, type Visitors } from '../lib/shop-summary.ts';

const money = (cents: number) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
const day = (seconds: number) =>
  new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' }).format(seconds * 1000);
const time = (seconds: number) =>
  new Intl.DateTimeFormat('en-CA', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Toronto' }).format(seconds * 1000);
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-CA')} ${n === 1 ? one : many}`;
const whole = (n: number) => n.toLocaleString('en-CA');
const dayOf = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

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
.ov-steps { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
.ov-part { display: grid; gap: 10px; margin-top: 8px; }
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

const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames(['en-CA'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** Cloudflare Web Analytics: who came, to which pages, from where. Nothing at all when it is not connected. */
function Visits(props: { visitors: Visitors }): ReactElement | null {
  const { visitors } = props;
  if (!visitors.connected) return null;
  if ('error' in visitors) return h('p', { className: 'ov-note' }, `Visitor numbers are missing: ${visitors.error}`);
  const list = (title: string, rows: string[]) =>
    h(
      'div',
      null,
      h('h3', null, title),
      rows.length ? h('ul', { className: 'ov-list' }, rows.map((row) => h('li', { key: row }, row))) : h('p', { className: 'ov-quiet' }, 'Nothing yet.')
    );
  return h(
    'section',
    { className: 'ov-part' },
    h('h3', null, 'Visitors, last 30 days'),
    h(
      'div',
      { className: 'ov-steps' },
      h(Tile, { title: 'Visits', figure: whole(visitors.visits) }),
      h(Tile, { title: 'Pages looked at', figure: whole(visitors.pageViews) })
    ),
    h(
      'div',
      { className: 'ov-groups' },
      list('Most looked at', visitors.pages.map((p) => `${p.path} · ${whole(p.views)}`)),
      list('Where visits came from', visitors.sources.map((s) => `${s.from || 'Typed in, a bookmark, or an app'} · ${whole(s.visits)}`)),
      list('Countries', visitors.countries.map((c) => `${countryName(c.country)} · ${whole(c.visits)}`))
    ),
    h('p', { className: 'ov-quiet' }, 'From Cloudflare, which counts everyone and sets no cookie. It counts a sample, so small numbers are rounded to tens.')
  );
}

/** Google Analytics: from arriving to buying. Nothing at all when it is not connected. */
function Journey(props: { funnel: Funnel; withVisitors: boolean }): ReactElement | null {
  const { funnel, withVisitors } = props;
  if (!funnel.connected) return null;
  if ('error' in funnel) return h('p', { className: 'ov-note' }, `Visitor numbers are missing: ${funnel.error}`);
  return h(
    'section',
    { className: 'ov-part' },
    h('h3', null, 'From looking to buying, last 30 days'),
    h(
      'div',
      { className: 'ov-steps' },
      withVisitors
        ? h(Tile, { title: 'Visitors', figure: whole(funnel.visitors) }, h('p', { className: 'ov-quiet' }, `in ${count(funnel.visits, 'visit')}`))
        : null,
      h(Tile, { title: 'Looked at a piece', figure: whole(funnel.viewed) }, h('p', { className: 'ov-quiet' }, 'times')),
      h(Tile, { title: 'Added to a cart', figure: whole(funnel.carted) }, h('p', { className: 'ov-quiet' }, 'times')),
      h(Tile, { title: 'Went to pay', figure: whole(funnel.checkouts) }, h('p', { className: 'ov-quiet' }, 'times')),
      h(Tile, { title: 'Bought', figure: whole(funnel.purchases) }, h('p', { className: 'ov-quiet' }, funnel.purchases === 1 ? 'order' : 'orders'))
    ),
    h(
      'p',
      { className: 'ov-quiet' },
      'From Google Analytics, which counts visitors in Europe, the UK and Quebec only roughly, because no cookie is set for them. The sales above are the exact record.'
    )
  );
}

/** Search Console: how the shop is found on Google. Nothing at all when it is not connected. */
function Found(props: { search: Search }): ReactElement | null {
  const { search } = props;
  if (!search.connected) return null;
  if ('error' in search) return h('p', { className: 'ov-note' }, `Search numbers are missing: ${search.error}`);
  return h(
    'section',
    { className: 'ov-part' },
    h('h3', null, `On Google, ${dayOf(search.from)} to ${dayOf(search.to)}`),
    h(
      'div',
      { className: 'ov-steps' },
      h(Tile, { title: 'Shown in results', figure: whole(search.shown) }, h('p', { className: 'ov-quiet' }, 'times')),
      h(Tile, { title: 'Clicked', figure: whole(search.clicks) }, h('p', { className: 'ov-quiet' }, 'times')),
      h(
        Tile,
        { title: 'Usual place', figure: search.position === null ? 'n/a' : String(search.position) },
        h('p', { className: 'ov-quiet' }, '1 is the top of the page')
      )
    ),
    search.queries.length
      ? h(
          'ul',
          { className: 'ov-list' },
          search.queries.map((q) =>
            h('li', { key: q.query }, `“${q.query}” · shown ${whole(q.shown)} · clicked ${whole(q.clicks)}`)
          )
        )
      : h('p', { className: 'ov-quiet' }, 'No searches recorded in these days yet.'),
    h('p', { className: 'ov-quiet' }, 'From Google Search Console, which runs about two days behind.')
  );
}

type Numbers = { state: 'loading' } | { state: 'unavailable'; why: string } | { state: 'ready'; overview: Overview };

function Figures(props: { numbers: Numbers }): ReactElement {
  const { numbers } = props;
  if (numbers.state === 'loading') return h('p', { className: 'ov-quiet' }, 'Fetching the numbers…');
  if (numbers.state === 'unavailable') {
    return h('p', { className: 'ov-note' }, `The numbers are not available just now: ${numbers.why} The links below still work.`);
  }

  const { shelf, payments, visitors, funnel, search, at } = numbers.overview;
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
    // An older deployment of the site answers without these three.
    visitors ? h(Visits, { visitors }) : null,
    funnel ? h(Journey, { funnel, withVisitors: !(visitors?.connected && 'visits' in visitors) }) : null,
    search ? h(Found, { search }) : null,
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

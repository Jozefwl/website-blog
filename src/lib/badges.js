// Live Uptime Kuma badges (SVG images straight from the monitoring server).
// Status: a single pill (this Uptime Kuma ignores labelColor on status badges, so no label).
// Uptime: last 24 h, dark label + accent value.
const BASE = 'https://monitoring.waldoserver.top/api/badge';
const STYLE = 'for-the-badge';

const url = (path, params) => `${BASE}/${path}?${new URLSearchParams(params)}`;

// labels: { online, offline, uptime } in the page's language.
export function badgeUrls(monitorId, labels) {
  return {
    status: url(`${monitorId}/status`, {
      style: STYLE,
      label: '',
      upLabel: labels.online,
      downLabel: labels.offline,
      upColor: '16a34a',
      downColor: 'dc2626',
    }),
    uptime: url(`${monitorId}/uptime/24`, {
      style: STYLE,
      label: labels.uptime,
      labelColor: '0d1017',
      color: '4f7cff',
    }),
  };
}

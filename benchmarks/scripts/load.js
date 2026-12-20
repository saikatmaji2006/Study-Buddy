import http from 'k6/http';
import { check } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend, Counter } from 'k6/metrics';
const url = __ENV.BENCH_URL;
if (url !== 'http://127.0.0.1:18080') throw new Error('Only the isolated local API is allowed');
const tokens = new SharedArray('emulated Firebase tokens', () => JSON.parse(open(__ENV.BENCH_TOKENS)).tokens);
const mixedRoutes = [
  'global-feed','global-feed','global-feed','global-feed','global-feed','global-feed','global-feed',
  'personal-feed','personal-feed','personal-feed','personal-feed','personal-feed',
  'search','search','my-notes','my-notes','leaderboard','notifications','bookmarks','profile'
];
const routeTimes = {};
const routeCounts = {};
for (const name of [...new Set(mixedRoutes)]) {
  const metricName=name.replace(/-/g,'_');
  routeTimes[name] = new Trend('route_'+metricName,true);
  routeCounts[name] = new Counter('route_count_'+metricName);
}
export const options = {
  vus: Number(__ENV.VUS || 16),
  duration: __ENV.DURATION || '8s',
  discardResponseBodies: true,
  summaryTrendStats: ['avg','med','p(50)','p(95)','p(99)','max','min'],
  gracefulStop: '5s',
};
export default function () {
  const user = tokens[(__VU - 1) % tokens.length];
  const mixed = __ENV.BENCH_WORKLOAD === 'mixed';
  const name = mixed ? mixedRoutes[(__ITER + __VU) % mixedRoutes.length] : ((__ITER % 5) < 3 ? 'global-feed' : 'personal-feed');
  const paths = {
    'global-feed':'/api/posts/global?page=1&limit=20',
    'personal-feed':'/api/posts/for-you?page=1&limit=20',
    search:'/api/posts/search?q=Algorithms&page=1&limit=20',
    'my-notes':'/api/posts/my?page=1&limit=20',
    leaderboard:'/api/leaderboard?limit=20',
    notifications:'/api/notifications?page=1&limit=20',
    bookmarks:'/api/posts/bookmarks?page=1&limit=20',
    profile:'/api/auth/me',
  };
  const requestPath = paths[name];
  const response = http.get(url + requestPath, {
    headers: { Authorization: 'Bearer ' + user.token },
    tags: { name },
    timeout: '10s'
  });
  if(mixed){routeTimes[name].add(response.timings.duration);routeCounts[name].add(1);}
  check(response, { 'status 200': r => r.status === 200 });
}
export function handleSummary(data) {
  return { [__ENV.RESULT_FILE]: JSON.stringify(data) };
}

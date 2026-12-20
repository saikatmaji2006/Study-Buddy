
from pathlib import Path
import json
import math
import statistics
import hashlib
import subprocess
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
results_path = ROOT / "results.json"

def read(name, default=None):
    p = ROOT / name
    return json.loads(p.read_text(encoding="utf-8-sig")) if p.exists() else default

r = read("results.json", {})
sustain = read("sustain-results.json", {})
mixed = read("mixed-results.json", {})
warm_queue = read("queue-repeat-results.json", {})
extra = read("extra-results.json", {})
moderation = read("moderation-results.json", {})
coverage = read("coverage-results.json", {})
unit_tests = read("coverage-unit-tests.json", {})
dependencies = read("dependency-audit.json", {})
candidate_indexes = read("candidate-index-results.json", [])
load = r.get("load", [])
queue = warm_queue.get("queue") or r.get("queue", [])
sustain_runs = sustain.get("load", [])
actual = extra.get("actualCloudinary", [])
audit_text = (ROOT / "audit.md").read_text(encoding="utf-8")
def median(xs):
    vals = [v for v in xs if v is not None and isinstance(v, (int,float)) and math.isfinite(v)]
    return statistics.median(vals) if vals else None
def med(items, key):
    return median([item.get(key) for item in items])
def div(a,b):
    return a/b if a is not None and b else None
def reduction(before,after):
    return 100*(1-after/before) if before and after is not None else None
def change(before,after):
    return 100*(after/before-1) if before and after is not None else None
def f(num, places=2):
    return "N/A" if num is None else f"{num:,.{places}f}"
def pct(num):
    return "N/A" if num is None else f(num*100,2)+"%"
def fmt_reduction(value):
    return "N/A" if value is None else f(value,2)+"%"
def table(headers,rows):
    return "| "+" | ".join(headers)+" |\n|"+ "|".join(["---"]*len(headers))+"|\n"+"\n".join("| "+" | ".join(map(str,row))+" |" for row in rows)
def nested_med(items,key,sub):
    return median([item.get(key,{}).get(sub) for item in items])
def agg_load(items):
    if not items:return {}
    return dict(runs=len(items),requests=sum(x["requestCount"] for x in items),
        rps=med(items,'rps'),p50=med(items,'p50'),p95=med(items,'p95'),p99=med(items,'p99'),
        worstP95=max(x["p95"] for x in items),error=max(x["errorRate"] for x in items),
        feedReadsPerRequest=med(items,'feedReadsPerRequest'),mongoReadsPerRequest=med(items,'mongoReadsPerRequest'),
        hitRatio=div(sum(x['metrics']['hits'] for x in items),sum(x['metrics']['hits']+x['metrics']['misses'] for x in items)),
        cpuCore=nested_med(items,'cpu','apiCorePercent'),cpuHost=nested_med(items,'cpu','hostPercent'),
        peakRss=max(x['memory']['peakApiRssBytes'] for x in items)/1048576,
        peakHeap=max(x['memory']['peakApiHeapBytes'] for x in items)/1048576,
        duration=items[0]['seconds'])
sizes=sorted({x['dataset'] for x in load})
cache_rows=[]
cache_summary={}
for size in sizes:
    modes={on:agg_load([x for x in load if x['dataset']==size and x['vus']==16 and x['cacheEnabled']==on and x['phase']=='cache']) for on in [False,True]}
    off,on=modes[False],modes[True]
    if not off or not on:continue
    row={'posts':size,'off':off,'on':on,'p95ReductionPercent':reduction(off['p95'],on['p95']),
        'feedQueryReductionPercent':reduction(off['feedReadsPerRequest'],on['feedReadsPerRequest']),
        'overallQueryReductionPercent':reduction(off['mongoReadsPerRequest'],on['mongoReadsPerRequest']),
        'throughputImprovementPercent':change(off['rps'],on['rps'])}
    cache_summary[str(size)]=row
    cache_rows.append(row)

capacity=[]
for vus in sorted({x['vus'] for x in load if x['dataset']==100000 and x['cacheEnabled']}):
    items=[x for x in load if x['dataset']==100000 and x['cacheEnabled'] and x['vus']==vus]
    row=agg_load(items)
    row.update(vus=vus,passed=len(items)>=3 and row['worstP95']<=500 and row['error']<.01)
    capacity.append(row)
sustain_summary=agg_load(sustain_runs)
if sustain_summary:
    sustain_summary.update(vus=sustain_runs[0]['vus'],passed=len(sustain_runs)>=3 and sustain_summary['worstP95']<=500 and sustain_summary['error']<.01)
highest=max((x for x in capacity if x['passed']),key=lambda x:x['vus'],default=None)
resume_capacity=sustain_summary if sustain_summary.get('passed') else highest

mongo_rows=[]
leaderboard_rows=[]
for dataset in r.get('mongo',[]):
    size=dataset['size']
    for typ in ['global','section']:
        for mode in ['indexed','natural']:
            runs=[x for x in dataset['queries'] if x['type']==typ and x['mode']==mode]
            mongo_rows.append([size,typ,mode,f(med(runs,'docsExamined'),0),f(med(runs,'keysExamined'),0),f(med(runs,'returned'),0),f(nested_med(runs,'latencyMs','p50')),f(nested_med(runs,'latencyMs','p95'))])
    vals=dataset['leaderboard']
    leaderboard_rows.append([size,f(med(vals,'computeMs')),f(median([x['onDemand']['latencyMs']['p50'] for x in vals])),f(median([x['snapshotDb']['latencyMs']['p50'] for x in vals])),f(median([x['snapshotRedis']['latencyMs']['p50'] for x in vals]))])
def aggregate_queue(items):
    if not items:return {}
    return {'runs':len(items),'jobs':sum(x['jobs'] for x in items),'successfulJobs':sum(x['successfulJobs'] for x in items),'successfulFiles':sum(x['successfulFiles'] for x in items),
        'ackP50':nested_med(items,'ackMs','p50'),'ackP95':nested_med(items,'ackMs','p95'),'ackP99':nested_med(items,'ackMs','p99'),
        'waitP50':nested_med(items,'waitMs','p50'),'executionP50':nested_med(items,'executionMs','p50'),'endToEndP50':nested_med(items,'endToEndMs','p50'),
        'endToEndP95':nested_med(items,'endToEndMs','p95'),'jobsPerMinute':med(items,'jobsPerMinute')}
sq,aq=[aggregate_queue([x for x in queue if x['mode']==mode]) for mode in ['sync','async']]
ack_reduction=reduction(sq.get('ackP50'),aq.get('ackP50'))
reliability=r.get('reliability',[])+extra.get('reliability',[])+read('retry-results.json',[])
coverage_summary=coverage.get('total',{})
def fmt_cov(k):
    return f(coverage_summary.get(k,{}).get('pct'),1)
summary={'cache':cache_summary,'capacity':capacity,'sustain':sustain_summary,'queue':{'sync':sq,'async':aq,'ackReductionPercent':ack_reduction},'reliability':reliability}
lock=json.loads((ROOT.parent/'backend/package-lock.json').read_text(encoding='utf-8-sig'))
source_files=sorted((ROOT.parent/'backend/src').rglob('*.js'))+[ROOT.parent/'backend/package-lock.json']
source_hashes={str(p.relative_to(ROOT.parent)).replace('\\','/'):hashlib.sha256(p.read_bytes()).hexdigest() for p in source_files}
r['sourceSnapshot']={'gitHead':subprocess.check_output(['git','rev-parse','--short','HEAD'],cwd=ROOT.parent,text=True).strip(),
                     'workingTreeBackendSha256':hashlib.sha256(json.dumps(source_hashes,sort_keys=True).encode()).hexdigest(),
                     'files':source_hashes}
for name,version in r.get('versions',{}).get('packages',{}).items():
    if version=='see backend lockfile':
        r['versions']['packages'][name]=lock.get('packages',{}).get('node_modules/'+name,{}).get('version','unknown')
r.update(summary=summary,sustain=sustain,warmQueue=warm_queue,extra=extra,moderation=moderation,coverage=coverage,unitTests=unit_tests,dependencyAudit=dependencies,candidateIndexes=candidate_indexes)
r['mixedRead']=mixed
results_path.write_text(json.dumps(r,indent=2,ensure_ascii=False,allow_nan=False)+'\n',encoding='utf-8')

# All graphs visualize the per-run medians without inventing interpolated measurements.
graphs=ROOT/'graphs';graphs.mkdir(exist_ok=True)
plt.rcParams.update({'font.size':10,'axes.spines.top':False,'axes.spines.right':False,'figure.dpi':140,'savefig.dpi':150})
blue='#176b95';orange='#df8337';green='#217b65'
if cache_rows:
    fig,axes=plt.subplots(1,2,figsize=(10,4.2))
    x=np.arange(len(cache_rows));w=.34
    for ax,key,title,unit in [(axes[0],'p95','P95 request latency','ms'),(axes[1],'rps','HTTP throughput','requests/s')]:
        ax.bar(x-w/2,[a['off'][key] for a in cache_rows],w,label='Cache off',color=orange)
        ax.bar(x+w/2,[a['on'][key] for a in cache_rows],w,label='Warm cache',color=blue)
        ax.set_xticks(x,[f"{a['posts']:,}" for a in cache_rows]);ax.set_xlabel('Synthetic posts');ax.set_ylabel(unit);ax.set_title(title)
        ax.grid(axis='y',alpha=.2)
    axes[0].legend(frameon=False)
    fig.suptitle('16 simulated VUs • median of three runs');fig.tight_layout();fig.savefig(graphs/'cache-comparison.png',bbox_inches='tight');plt.close(fig)
if capacity:
    fig,axes=plt.subplots(1,2,figsize=(10,4))
    x=[a['vus'] for a in capacity]
    axes[0].plot(x,[a['p95'] for a in capacity],marker='o',color=blue)
    axes[0].axhline(500,color=orange,linestyle='--',label='500 ms threshold');axes[0].legend(frameon=False)
    axes[0].set_ylabel('P95 latency (ms)')
    axes[1].plot(x,[a['rps'] for a in capacity],marker='o',color=green);axes[1].set_ylabel('Requests/s')
    for ax in axes:ax.set_xlabel('Concurrent simulated VUs');ax.set_xticks(x);ax.grid(alpha=.2)
    fig.suptitle('100K posts • warm-cache capacity sweep');fig.tight_layout();fig.savefig(graphs/'capacity.png',bbox_inches='tight');plt.close(fig)
if mixed.get('load'):
    mixed_runs=mixed['load']
    routes=sorted({name for run in mixed_runs for name in run.get('routeLatency',{})})
    route_p95=sorted([(name.removeprefix('route_').replace('_',' '),median([run['routeLatency'][name].get('p(95)') for run in mixed_runs if name in run.get('routeLatency',{})])) for name in routes],key=lambda entry:entry[1] or 0)
    if route_p95:
        fig,ax=plt.subplots(figsize=(8,4.5))
        values=[val for _,val in route_p95]
        bars=ax.barh([name for name,_ in route_p95],values,color=[orange if val>500 else blue for val in values])
        ax.bar_label(bars,fmt='%.0f',padding=4,fontsize=9)
        ax.axvline(500,color='#555555',linestyle='--',label='500 ms target')
        ax.set_xlim(0,max(values)*1.16);ax.set_xlabel('Median run P95 (ms)');ax.set_title('100K posts • mixed reads at 16 VUs')
        ax.legend(frameon=False,loc='lower right');ax.grid(axis='x',alpha=.2)
        fig.tight_layout();fig.savefig(graphs/'mixed-route-latency.png',bbox_inches='tight');plt.close(fig)
if r.get('mongo'):
    fig,ax=plt.subplots(figsize=(8,4))
    x=np.arange(len(r['mongo']))
    for mode,color,label in [('indexed',blue,'Actual planner'),('natural',orange,'Forced collection scan')]:
        vals=[med([q for q in d['queries'] if q['type']=='global' and q['mode']==mode],'docsExamined') for d in r['mongo']]
        ax.plot(x,vals,marker='o',label=label,color=color)
    if candidate_indexes:
        vals=[q for q in candidate_indexes if q['type']=='global']
        ax.scatter([len(r['mongo'])-1],[med(vals,'docsExamined')],marker='D',s=70,color=green,label='Candidate compound index',zorder=5)
    ax.set_yscale('log');ax.set_xticks(x,[f"{d['size']:,}" for d in r['mongo']]);ax.set_xlabel('Synthetic posts');ax.set_ylabel('Documents examined (log scale)');ax.set_title('Global feed query executionStats')
    ax.legend(frameon=False);ax.grid(axis='y',alpha=.2)
    fig.tight_layout();fig.savefig(graphs/'mongo-documents-examined.png',bbox_inches='tight');plt.close(fig)
if sq and aq:
    fig,ax=plt.subplots(figsize=(7.4,4))
    x=np.arange(2);w=.34
    ax.bar(x-w/2,[sq['ackP50'],aq['ackP50']],w,label='HTTP acknowledgement',color=blue)
    ax.bar(x+w/2,[sq['endToEndP50'],aq['endToEndP50']],w,label='Persisted completion',color=green)
    ax.set_xticks(x,['Synchronous','BullMQ asynchronous']);ax.set_ylabel('Median ms');ax.set_title('Local media adapter • same processor',pad=36)
    ax.legend(frameon=False,loc='lower center',bbox_to_anchor=(.5,1.01),ncol=2)
    for container in ax.containers:ax.bar_label(container,fmt='%.0f',padding=3,fontsize=9)
    ax.set_ylim(0,max(sq['ackP50'],sq['endToEndP50'],aq['ackP50'],aq['endToEndP50'])*1.12)
    ax.grid(axis='y',alpha=.2)
    fig.tight_layout();fig.savefig(graphs/'upload-comparison.png',bbox_inches='tight');plt.close(fig)
if moderation.get('counts'):
    c=moderation['counts'];fig,ax=plt.subplots(figsize=(5,4))
    matrix=[[c['tn'],c['fp']],[c['fn'],c['tp']]]
    ax.imshow(matrix,cmap='Blues');ax.set_xticks([0,1],['Allow','Review']);ax.set_yticks([0,1],['Allow','Review']);ax.set_xlabel('Model flag');ax.set_ylabel('Evaluation label');ax.set_title('Limited academic/art review set')
    for i in range(2):
        for j in range(2):ax.text(j,i,matrix[i][j],ha='center',va='center',color='white' if matrix[i][j]>max(max(row) for row in matrix)/2 else '#171717',fontsize=16)
    fig.tight_layout();fig.savefig(graphs/'moderation-confusion.png',bbox_inches='tight');plt.close(fig)

lines=['# StudyBuddy Performance and Reliability Evaluation','',
       'Measured on a local isolated development workload. This is an engineering evaluation with short synthetic load trials, not evidence of production usage or a production-capacity guarantee.','',
       '## Executive results','']
if cache_rows:
    last=cache_rows[-1]
    lines += [f"At {last['posts']:,} seeded posts and 16 VUs, warm Redis reduced median-of-run P95 from {f(last['off']['p95'])} ms to {f(last['on']['p95'])} ms ({fmt_reduction(last['p95ReductionPercent'])}). The normalized reduction in feed-related MongoDB commands was {fmt_reduction(last['feedQueryReductionPercent'])}; overall read-command reduction was {fmt_reduction(last['overallQueryReductionPercent'])}.", '']
if resume_capacity:
    lines += [f"The highest passing tested cached stage was {resume_capacity['vus']} simultaneous simulated VUs, with median {f(resume_capacity['rps'],1)} requests/s and worst run P95 {f(resume_capacity['worstP95'])} ms across {resume_capacity['runs']} runs of {resume_capacity['duration']} seconds. The ceiling is bounded by the tested workload and the stated thresholds.",'']
if mixed.get('load'):
    mix=agg_load(mixed['load'])
    lines += [f"The mixed read workload reached only {f(mix['rps'],1)} requests/s at 16 VUs, with P95 {f(mix['p95'])} ms. Search and other uncached operations substantially increase database contention. The feed-only capacity metric must retain its workload qualification.",'']
if sq and aq:
    lines += [f"Queueing reduced median acknowledgement from {f(sq['ackP50'])} ms to {f(aq['ackP50'])} ms ({fmt_reduction(ack_reduction)}) for the local media adapter. The asynchronous comparator verified {aq['successfulJobs']}/{aq['jobs']} jobs and {aq['successfulFiles']} original/preview pairs. The real 5/min worker limiter remains a separate throughput constraint.",'']
failed=[x for x in reliability if not x.get('passed')]
lines += [f"Reliability observations include {len(reliability)-len(failed)} passing checks and {len(failed)} failing checks. Prioritize the findings below before using this project as a production benchmark.",'',
          '## Environment and methodology','',
          table(['Item','Measured configuration'],[
            ['CPU',r.get('hardware',{}).get('cpu','N/A')],['Logical cores',r.get('hardware',{}).get('logicalCpus','N/A')],
            ['Host RAM (GiB)',f(r.get('hardware',{}).get('totalMemoryBytes',0)/2**30,2)],
            ['OS',str(r.get('hardware',{}).get('platform'))+' '+str(r.get('hardware',{}).get('release'))],
            ['Repository snapshot',r['sourceSnapshot']['gitHead']+' plus working tree; backend file SHA-256 manifest in results.json'],
            ['Node',r.get('versions',{}).get('node')],['k6',r.get('versions',{}).get('k6')],
            ['MongoDB',r.get('versions',{}).get('mongo')],['Redis',r.get('versions',{}).get('redis')],
            ['Mongo image',r.get('versions',{}).get('mongoImage')],['Redis image',r.get('versions',{}).get('redisImage')],
            ['Connection pool',10],['Authentication','Firebase Auth Emulator, 128 identities; no live OAuth/signature/network measurements'],
            ['Measured workload','60% global / 40% section feed, page 1, limit 20, 20 sections, no think time'],
            ['Rate limiting','Global limiter omitted only in isolated harness; original auth/upload limiter retained'],
            ['Scope','Actual production route handlers and models; cron, general limiter and request logging excluded during read load'],
            ['Method','Three runs per condition, warm keys, cache reset, alternated order. Median of run percentiles; not pooled percentiles. Service/worker sample quantiles use nearest rank.'],
            ['Capacity criteria','All three runs P95 ≤500 ms and HTTP error rate <1%; bounded by tested stages.'],
            ['CPU and memory','API process CPU in single-core percent; system-wide CPU across logical cores; RSS sampled at 250 ms; Docker after-run snapshots in results.json.']
          ]),'', 'Dependencies: '+', '.join(f"{k} {v}" for k,v in r.get('versions',{}).get('packages',{}).items())+'.','',
          table(['Posts','Synthetic users','Published/ready','Sections','Seed ms'],[[d['posts'],d['users'],d['visible'],d['sections'],f(d['seedMs'])] for d in r.get('datasets',[])]),'',
          'No real user accounts were load-tested. The two higher-volume datasets have two cohorts with no published posts because of deterministic visibility skew; 126 verified emulator tokens are reused above 126 VUs. Thanks counters are read-oriented synthetic fixtures. All comparisons at a given dataset use exactly the same seeded data. See [README.md](README.md) for reproduction.','',
          '## API and Redis measurements','',
          table(['Posts','Cache','RPS','P50 ms','P95 ms','P99 ms','Worst P95','Max error','API CPU % of core','Host CPU %','Peak RSS MiB','Requests'],[
            [x['posts'],label,f(a['rps'],1),f(a['p50']),f(a['p95']),f(a['p99']),f(a['worstP95']),pct(a['error']),f(a['cpuCore'],1),f(a['cpuHost'],1),f(a['peakRss'],1),a['requests']]
            for x in cache_rows for label,a in [('Off',x['off']),('Warm',x['on'])]]),'',
          table(['Posts','P95 reduction','Feed reads/request off → on','Feed query reduction','All reads/request off → on','Overall query reduction','Hit ratio','Throughput improvement'],[
            [x['posts'],fmt_reduction(x['p95ReductionPercent']),f(x['off']['feedReadsPerRequest'],3)+' → '+f(x['on']['feedReadsPerRequest'],3),fmt_reduction(x['feedQueryReductionPercent']),
            f(x['off']['mongoReadsPerRequest'],3)+' → '+f(x['on']['mongoReadsPerRequest'],3),fmt_reduction(x['overallQueryReductionPercent']),pct(x['on']['hitRatio']),fmt_reduction(x['throughputImprovementPercent'])] for x in cache_rows]),'',
          'Feed-related reads count Post queries and author population reads. Overall reads include authentication. Cache-hit ratio excludes the revision GET. Query changes are normalized by completed requests because cache-on handles more requests in the same duration. Hit rate is for a warm, read-only workload, not a real traffic hit rate.','',
          '![Cache latency and throughput](graphs/cache-comparison.png)','',
          '### Capacity sweep at 100K posts','',
          table(['VUs','Runs','Seconds','Median RPS','P50 ms','P95 ms','P99 ms','Worst P95 ms','Max error','Pass'],[
            [x['vus'],x['runs'],x['duration'],f(x['rps'],1),f(x['p50']),f(x['p95']),f(x['p99']),f(x['worstP95']),pct(x['error']),'Yes' if x['passed'] else 'No'] for x in capacity]),'',
          '![Capacity sweep](graphs/capacity.png)','']
if sustain_summary:
    lines += ['### Longer confirmation','',table(['VUs','Runs × seconds','Requests','Median RPS','P50 ms','P95 ms','P99 ms','Worst P95 ms','Max error','Pass'],[[sustain_summary['vus'],f"{sustain_summary['runs']} × {sustain_summary['duration']}",sustain_summary['requests'],f(sustain_summary['rps'],1),f(sustain_summary['p50']),f(sustain_summary['p95']),f(sustain_summary['p99']),f(sustain_summary['worstP95']),pct(sustain_summary['error']),'Yes' if sustain_summary['passed'] else 'No']]),'',
              f"At the confirmation stage the API used a median {f(sustain_summary['cpuCore'],1)}% of one CPU core and the host used {f(sustain_summary['cpuHost'],1)}% of total logical CPU capacity. Peak API RSS across the three runs was {f(sustain_summary['peakRss'],1)} MiB.",'']
lines += ['The highest passing tested stage is a bounded local result, not a proof of the maximum sustainable production capacity. No 24-hour soak or distributed load generation was performed. The next failed stage and latency/throughput curve identify saturation evidence.','',
          ]
mixed_runs=mixed.get('load',[])
if mixed_runs:
    m=agg_load(mixed_runs)
    lines += ['### Mixed API read workload at 100K posts','',
              'A separate three-run test at 16 VUs cycles through 35% global feed, 25% section feed, 10% search, 10% My Notes, 5% leaderboard, 5% notifications, 5% bookmarks and 5% profile. Snapshot ranking and feed caches are warm. This workload includes an unindexed regex search, and its results remain distinct from the feed capacity comparison.','',
              table(['Runs','RPS','P50 ms','P95 ms','P99 ms','Max error','All Mongo reads/request','API CPU % of core','Host CPU %','Peak RSS MiB'],[[m['runs'],f(m['rps'],1),f(m['p50']),f(m['p95']),f(m['p99']),pct(m['error']),f(m['mongoReadsPerRequest'],2),f(m['cpuCore'],1),f(m['cpuHost'],1),f(m['peakRss'],1)]]),'']
    route_names=sorted({k for run in mixed_runs for k in run.get('routeLatency',{})})
    route_rows=[]
    for key in route_names:
        values=[run['routeLatency'][key] for run in mixed_runs if key in run.get('routeLatency',{})]
        count_key='route_count_'+key.removeprefix('route_')
        route_rows.append([key.removeprefix('route_').replace('_',' '),sum(run.get('routeCounts',{}).get(count_key,0) for run in mixed_runs),f(med(values,'p(50)')),f(med(values,'p(95)')),f(med(values,'p(99)'))])
    lines += [table(['Endpoint','Requests','P50 ms','P95 ms','P99 ms'],route_rows),'','![Mixed route latency](graphs/mixed-route-latency.png)','']
lines += ['## MongoDB query and leaderboard measurements','',
          'Query test uses the existing MongoDB planner and a forced natural collection scan on an identical filter/sort/limit. Each repetition includes 10 wall-clock queries plus executionStats. Existing indexes may still examine most candidate rows and incur a sort; the data below do not justify claiming all indexed queries are faster.','',
          table(['Posts','Feed','Plan','Documents examined','Keys examined','Returned','P50 ms','P95 ms'],mongo_rows),'',
          '![Mongo documents examined](graphs/mongo-documents-examined.png)','']
if candidate_indexes:
    lines += ['### Candidate compound indexes on the isolated 100K collection','',
              table(['Feed','Runs','Documents examined','Keys examined','P50 ms','P95 ms'],[
                  [typ,len(vals),f(med(vals,'docsExamined'),0),f(med(vals,'keysExamined'),0),f(nested_med(vals,'latencyMs','p50')),f(nested_med(vals,'latencyMs','p95'))]
                  for typ in ['global','section'] for vals in [[x for x in candidate_indexes if x['type']==typ]]
              ]),'','The candidate compound indexes were created and removed only in the disposable database. Compare these against the existing-planner rows at 100K; no application index or production configuration was changed.','']
lines += [
          '### Leaderboard','',
          table(['Posts','Full recompute ms','On-demand aggregate P50 ms','Precomputed DB P50 ms','Precomputed Redis P50 ms'],leaderboard_rows),'',
          'The on-demand aggregation mirrors the current group, lookup, filtering and sort (returns aggregation shape). Snapshot DB reads populate the user and return rank entries; warm Redis returns cached entries. Full recompute includes deleting/inserting ranks and serial updates of the top 50 users. This is a direct service/data-layer comparison, not a distinct API load test.','',
          '## BullMQ and media pipeline','']
if sq and aq:
    lines += [table(['Mode','Runs','Jobs','Verified jobs','Verified file pairs','ACK P50 ms','ACK P95 ms','ACK P99 ms','Queue wait P50 ms','Execution P50 ms','E2E P50 ms','E2E P95 ms','Jobs/min batch rate'],[
       [mode,x['runs'],x['jobs'],x['successfulJobs'],x['successfulFiles'],f(x['ackP50']),f(x['ackP95']),f(x['ackP99']),f(x['waitP50']),f(x['executionP50']),f(x['endToEndP50']),f(x['endToEndP95']),f(x['jobsPerMinute'],1)] for mode,x in [('Inline',sq),('BullMQ',aq)]]),'',
       '![Upload timing comparison](graphs/upload-comparison.png)','',
       f"Acknowledgement reduction is {fmt_reduction(ack_reduction)}. The batch rate is an experimental comparison without the real worker limiter. The local vendor adapter uses 40 ms per upload operation, actual NSFWJS image inference, real disk file bytes and a decoded preview. Queue wait and execution are BullMQ timestamps; synchronous wait is zero by construction. Both modes use 2 concurrent requests and 6 jobs per repeat. Each job is one benign 128×128 PNG. Latency is median of per-run percentiles. The initial run was recorded separately from the explicitly warmed comparison.",'']
lim=r.get('productionWorkerLimiter',{})
if lim:
    lines += [f"The existing worker factory limits {lim['max']} jobs per {lim['durationMs']/1000:.0f} seconds with concurrency {lim['concurrency']}. In the separate six-job burst, {lim['successful']}/{lim['jobs']} jobs verified successfully over {f(lim['elapsedMs']/1000,2)} seconds. The highest queue wait was {f(lim['queueWaitMs']['max']/1000,2)} seconds. Do not use the unrestricted experimental jobs/minute as the configured worker's sustainable capacity.",'']
lines += ['### Actual external integration','']
if actual:
    rows=[]
    for mode in ['sync','async']:
        vals=[x for x in actual if x['mode']==mode]
        rows.append([mode,len(vals),sum(x.get('verified',False) for x in vals),f(med(vals,'ackMs')),f(med(vals,'waitMs')),f(med(vals,'executionMs')),f(med(vals,'endToEndMs'))])
    lines += [table(['Mode','Single-job repeats','Verified files/jobs','ACK P50 ms','Wait P50 ms','Execution P50 ms','E2E P50 ms'],rows),'',
              f"Actual-provider median acknowledgement reduction was {fmt_reduction(reduction(med([x for x in actual if x['mode']=='sync'],'ackMs'),med([x for x in actual if x['mode']=='async'],'ackMs')))}.",
              f"Actual Cloudinary used six small sequential synthetic jobs with isolated MongoDB/Redis and Firebase emulator. All generated asset cleanup results are recorded; {sum(x.get('verifiedAbsent',False) for x in extra.get('cleanup',[]))}/{len(extra.get('cleanup',[]))} assets verified absent. This low-volume external comparison deliberately does not estimate provider throughput. The configured account is used only when explicitly enabled; production database and Redis credentials are never used.",'']
else:
    lines += ['External comparison unavailable or incomplete; reason in extra-results.json. No production external throughput is inferred.','']
lines += ['## AI moderation evaluation','']
if moderation:
    c=moderation.get('counts',{})
    lines += [moderation.get('dataset',''),'',table(['Measure','Value'],[
        ['Model loaded',moderation.get('loaded')],['Distinct images',len(moderation.get('labels',[]))],['Excluded images',len(moderation.get('excluded',[]))],
        ['TP / FP / TN / FN',f"{c.get('tp',0)} / {c.get('fp',0)} / {c.get('tn',0)} / {c.get('fn',0)}"],
        ['Precision',pct(moderation.get('precision'))],['Recall',pct(moderation.get('recall'))],['F1-score',f(moderation.get('f1'),3)],
        ['False positive rate',pct(moderation.get('falsePositiveRate'))],['False negative rate',pct(moderation.get('falseNegativeRate'))],
        ['Valid predictions (all repeats)',len(moderation.get('predictions',[]))],['Excluded fallback responses',len(moderation.get('fallbacks',[]))],
        ['Model load ms',f(moderation.get('modelLoadMs'))],['Inference P50 / P95 / P99 ms',' / '.join(f(moderation.get('latencyMs',{}).get(k)) for k in ['p50','p95','p99'])]
    ]),'','![Moderation confusion matrix](graphs/moderation-confusion.png)','',
              'The classifier uses MobileNetV2, TensorFlow.js CPU and sharp. The operational review label is a small curated policy-boundary dataset, not a validated binary NSFW ground truth or a representative erotic-image dataset. Artistic nudity is non-sexual and may be appropriate for academic sharing; the label is human review, not “pornographic”. Precision is undefined when there are no positive predictions; the report preserves N/A. Do not generalize accuracy or safety from this small set. Dataset sources: [Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access), [NSFWJS](https://github.com/infinitered/nsfwjs).','']
else:lines+=['Moderation evaluation pending or unavailable.','']
lines+=['## Reliability and security verification','',
        table(['Check','Result','Evidence'],[[x.get('test'),'PASS' if x.get('passed') else 'FAIL',
           (f"expected {x.get('expected')}; counter {x.get('actualCount')}; array {x.get('actualArray')}; relations {x.get('actualRelations')}" if 'actualCount' in x else
            f"HTTP {x.get('status')}; {f(x.get('latencyMs'))} ms" if 'status'in x else
            f"{f(x.get('elapsedMs'))} ms" if 'elapsedMs'in x else
            f"Verified after {x.get('details',{}).get('attemptsMade')} attempts" if 'details'in x and 'attemptsMade'in x['details'] else
            f"{x.get('attempts')} attempts; visible {x.get('visible')}" if 'attempts'in x else 'See results.json')] for x in reliability]),'']
tests=r.get('automatedTests',{})
retry_cases=[x for x in reliability if x.get('test','').startswith('Transient storage failure')]
if retry_cases:
    lines += [f"Transient retry recovery was {sum(bool(x.get('passed')) for x in retry_cases)}/{len(retry_cases)} injected failures in these trials ({pct(div(sum(bool(x.get('passed')) for x in retry_cases),len(retry_cases)))}). The terminal missing-input test intentionally exhausted all three attempts; it is not counted as a recoverable failure.",'']
lines += [f"Vitest/Supertest executed {tests.get('numTotalTests','N/A')} tests; {tests.get('numPassedTests','N/A')} passed and {tests.get('numFailedTests','N/A')} failed. These cover authenticated feeds, denial for anonymous/invalid tokens/non-admin, unpublished note isolation, page sizes, invalid IDs/profile, unsupported/oversized uploads, pending verification and original upload rate limiting.",'']
if unit_tests:lines += [f"The existing backend Node regression suite executed {unit_tests.get('tests')} tests, with {unit_tests.get('pass')} passed and {unit_tests.get('fail')} failed.",'']
if coverage_summary:
    lines += [table(['Backend coverage','%'],[['Lines',fmt_cov('lines')],['Statements',fmt_cov('statements')],['Functions',fmt_cov('functions')],['Branches',fmt_cov('branches')]]),'',
              'Coverage is collected against the actual backend source during the separate Vitest/Supertest run and the Node regression suite. The benchmark drivers and other manual runs are excluded. See results.json for per-file coverage.','']
if dependencies:
    dep_rows=[]
    for scope,entry in dependencies.items():
        counts=entry.get('metadata',{}).get('vulnerabilities',{})
        dep_rows.append([scope,counts.get('total','N/A'),counts.get('critical','N/A'),counts.get('high','N/A'),counts.get('moderate','N/A'),counts.get('low','N/A')])
    lines += ['### Dependency advisory scan','',table(['Package scope','Total','Critical','High','Moderate','Low'],dep_rows),'',
              'npm audit package counts are advisory/dependency metadata, can overlap between scopes and may include dev-only packages. Triage reachability and patch compatibility before deployment. More details are in results.json.','']
    direct=[]
    for scope,entry in dependencies.items():
        for package,advisory in entry.get('vulnerabilities',{}).items():
            if advisory.get('isDirect') and advisory.get('severity') in ('critical','high'):
                direct.append([scope,package,advisory.get('severity')])
    if direct:
        lines += [table(['Scope','Direct dependency','Highest advisory severity'],direct),'']
lines += [audit_text,'',
          '## Resume metrics supported by the data','',
          '**StudyBuddy — Academic Resource Sharing Platform**','',
          'Node.js | Express.js | MongoDB | Redis | BullMQ | React | Cloudinary | TensorFlow.js','']
if resume_capacity:
    lines += [f"- Engineered a full-stack academic resource-sharing platform with 30 application REST API endpoints, Firebase JWT authentication and role-based publishing controls, achieving **{f(resume_capacity['rps'],0)} requests/sec** across **{resume_capacity['vus']} concurrent simulated users** on 100K synthetic posts (median of three {resume_capacity['duration']}s local warm-cache tests)."]
if cache_rows:
    x=cache_rows[-1]
    lines += [f"- Reduced P95 feed latency by **{f(x['p95ReductionPercent'],1)}% ({f(x['off']['p95'],1)} ms to {f(x['on']['p95'],1)} ms)** and MongoDB feed-related read commands per request by **{f(x['feedQueryReductionPercent'],1)}%** with Redis cache-aside caching on a 16-VU, 100K-post synthetic workload."]
if sq and aq:
    external_clause=f" and verified {sum(x.get('verified',False) for x in actual)}/{len(actual)} low-volume real Cloudinary jobs" if actual else ""
    lines += [f"- Decoupled media processing from API requests using BullMQ and Redis, reducing median upload acknowledgement latency by **{f(ack_reduction,1)}%** with a mocked storage adapter and verifying **{f(100*aq['successfulJobs']/aq['jobs'],0)}% ({aq['successfulJobs']}/{aq['jobs']})** successful asynchronous job completion; exercised exponential retry backoff{external_clause}."]
lines += ['','The request rate uses the median achieved RPS of passing repeated runs, not a real user count. The cache improvement is attributed to the controlled cache comparison, rather than claiming that indexes or leaderboard computation caused that change. The job success rate covers the verified experimental samples only. No production-scale/user-adoption claim is supported.','',
          '## Limitations and next measurements','',
          '- Short single-host synthetic measurements are sensitive to local CPU/memory pressure, WSL/Docker resource allocation, warm cache, and process instrumentation. Production OAuth latency, internet RTT, reverse proxy, rate limits and deployment topology differ.',
          '- Read workload concentrates on first-page feeds; search, deep pagination, write traffic, cold churn, multi-instance failover and prolonged load need separate representative workloads. The measured index plans expose the existing query shape and do not claim optimal indexes.',
          '- Retry injection covers storage/processing errors and terminal missing input, not a full host/power-loss test or disaster recovery drill. External Cloudinary uses tiny isolated benign fixtures and small samples. Model labels are limited policy tests.',
          '- Source findings describe unresolved issues. Do not treat passing test cases or successful HTTP events as proof that the system complies with OWASP ASVS or is production-ready.']
if r.get('aborted'):lines += ['','**Incomplete main run** '+str(r['aborted'])]
if extra.get('errors'):lines += ['','**Extra scenario errors** '+str(extra['errors'])]
(ROOT/'report.md').write_text('\n'.join(lines)+'\n',encoding='utf-8')
print('Generated report.md and',len(list(graphs.glob('*.png'))),'graphs')

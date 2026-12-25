import subprocess,json,time,csv,os,sys
from urllib.request import Request,urlopen
def k(*cmd):
    return subprocess.check_output(['kubectl','-n','specpilot',*cmd],text=True)
def number(val):
    for suffix,mul in [('Ki',1024),('Mi',1048576),('Gi',1073741824),('m',.001),('n',1e-9),('u',1e-6)]:
        if val.endswith(suffix): return float(val[:-len(suffix)])*mul
    return float(val)
def sample():
    lines=[]
    def add(name,target,v):
        lines.append('specpilot_'+name+'{target="'+target+'"} '+str(v))
    for r in k('top','pods','-l','lab=specpilot','--no-headers').splitlines():
        pod,cpu,mem=r.split()[:3]
        if '<' not in r:
            add('cpu',pod,number(cpu))
            add('memory',pod,number(mem))
    for x in json.loads(k('get','pods,deploy','-l','lab=specpilot','-o','json'))['items']:
        name=x['metadata']['name']
        s=x.get('status',{})
        if x['kind']=='Deployment':
            add('ready',name,s.get('readyReplicas',0))
        else:
            add('available',name,int(any(c['type']=='Ready' and c['status']=='True' for c in s.get('conditions',[]))))
            add('restarts',name,sum(c['restartCount'] for c in s.get('containerStatuses',[])))
    phase=open('reports/phase').read().strip()
    file='reports/'+phase+'_stats.csv'
    if os.path.exists(file):
        with open(file) as f:
            for row in csv.DictReader(f):
                if row.get('Name')=='Aggregated':
                    for metric,col in [('latency','Average Response Time'),('rps','Requests/s'),('errors','Failures/s')]:
                        add(metric,phase,float(row[col] or 0))
    body='\n'.join(lines)+'\n'
    urlopen(Request('http://127.0.0.1:19091/metrics/job/specpilot',body.encode(),method='PUT'),timeout=5).close()
    print(time.time(),phase,k('get','hpa','backend'),body,flush=True)
while True:
    try: sample()
    except Exception as e: print(e,file=sys.stderr,flush=True)
    time.sleep(6)

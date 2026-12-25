"""Render the namespace-scoped lab manifests with Python and PyYAML."""
import yaml, json
from pathlib import Path
out = Path(__file__).parent
docs = []
def resource(kind, name, spec=None, **kw):
    obj = dict(apiVersion={'Deployment':'apps/v1','HorizontalPodAutoscaler':'autoscaling/v2'}.get(kind,'v1'),
               kind=kind,metadata=dict(name=name,namespace='specpilot',labels={'lab':'specpilot','app':name}),**kw)
    if spec is not None: obj['spec']=spec
    docs.append(obj)
def deploy(name, image, port, path, mem, cpu='50m', env=None, mounts=None, args=None, replicas=1):
    labels={'app':name,'lab':'specpilot'}
    c=dict(name=name,image=image,ports=[dict(containerPort=port)],
           resources=dict(requests=dict(cpu=cpu,memory='48Mi'),limits=dict(cpu='600m',memory=mem)))
    check=dict(httpGet=dict(path=path,port=port)) if path else dict(tcpSocket=dict(port=port))
    c['readinessProbe']=dict(**check,periodSeconds=4,timeoutSeconds=3)
    c['livenessProbe']=dict(**check,initialDelaySeconds=100,periodSeconds=15,failureThreshold=5,timeoutSeconds=4)
    pod=dict(containers=[c],automountServiceAccountToken=False)
    if image.startswith('rahilahmad'): pod['imagePullSecrets']=[dict(name='dockerhub-secret')]
    if args: c['args']=args
    if env:
        c['env']=[dict(name=k,value=v) if v else dict(name=k,valueFrom=dict(secretKeyRef=dict(name='lab-runtime',key=k))) for k,v in env.items()]
    if mounts:
        pod['volumes']=[]
        c['volumeMounts']=[]
        for key,dest in mounts.items():
            src=dict(persistentVolumeClaim=dict(claimName=key)) if key=='mongo-data' else dict(configMap=dict(name=key))
            pod['volumes'].append(dict(name=key,**src))
            c['volumeMounts'].append(dict(name=key,mountPath=dest))
    strategy=dict(type='Recreate') if name=='mongo' else dict(type='RollingUpdate',rollingUpdate=dict(maxUnavailable=0,maxSurge=1))
    resource('Service',name,dict(selector=labels,ports=[dict(port=port,targetPort=port)]))
    resource('Deployment',name,dict(replicas=replicas,selector=dict(matchLabels=labels),strategy=strategy,template=dict(metadata=dict(labels=labels),spec=pod)))
def save(name):
    (out/name).write_text(yaml.safe_dump_all(docs,sort_keys=False),encoding='utf8')
    docs.clear()
resource('PersistentVolumeClaim','mongo-data',dict(storageClassName='standard',accessModes=['ReadWriteOnce'],resources=dict(requests=dict(storage='1Gi'))))
deploy('mongo','mongo:7',27017,None,'400Mi',mounts={'mongo-data':'/data/db'},args=['--wiredTigerCacheSizeGB','0.25'],env={'MONGO_INITDB_ROOT_USERNAME':'lab','MONGO_INITDB_ROOT_PASSWORD':None})
def img(name): return 'rahilahmad/specpilot:'+name+'-BUILD_TAG_HERE'
deploy('ai-service',img('ai-service'),8000,'/health','1152Mi',env={'AI_SERVICE_SECRET':None,'OMP_NUM_THREADS':'1'})
deploy('backend',img('backend'),5000,'/api/health','320Mi','100m',dict(MONGO_URI=None,JWT_SECRET=None,OTP_SECRET=None,AI_SERVICE_SECRET=None,CLIENT_URL='http://localhost:8090',AI_SERVICE_URL='http://ai-service:8000'))
deploy('frontend',img('frontend'),80,'/','64Mi',replicas=2)
resource('HorizontalPodAutoscaler','backend',dict(scaleTargetRef=dict(apiVersion='apps/v1',kind='Deployment',name='backend'),minReplicas=1,maxReplicas=3,behavior=dict(scaleDown=dict(stabilizationWindowSeconds=15)),metrics=[dict(type='Resource',resource=dict(name='cpu',target=dict(type='Utilization',averageUtilization=55)))]))
save('app.yaml')
def config(name,file,data):
    resource('ConfigMap',name,data={file:yaml.safe_dump(data) if not isinstance(data,str) else data})
deploy('pushgateway','prom/pushgateway:v1.10.0',9091,'/-/ready','96Mi')
config('scrape','prometheus.yml',{'global':{'scrape_interval':'5s'},'scrape_configs':[dict(job_name='specpilot',honor_labels=True,static_configs=[dict(targets=['pushgateway:9091'])])]})
deploy('prometheus','prom/prometheus:v2.55.1',9090,'/-/ready','300Mi',mounts={'scrape':'/etc/prometheus'},args=['--config.file=/etc/prometheus/prometheus.yml','--storage.tsdb.retention.time=2h','--storage.tsdb.path=/prometheus'])
config('sources','source.yaml',dict(apiVersion=1,datasources=[dict(name='Prometheus',uid='prom',type='prometheus',access='proxy',url='http://prometheus:9090',isDefault=True)]))
config('providers','provider.yaml',dict(apiVersion=1,providers=[dict(name='lab',type='file',options=dict(path='/dashboards'))]))
panels=[]
for i,(title,metric,unit) in enumerate([('Pod CPU','cpu','cores'),('Pod memory','memory','bytes'),('Ready replicas','ready','short'),('Container restarts','restarts','short'),('Request rate','rps','reqps'),('Mean response time','latency','ms'),('Pod availability','available','percentunit'),('HTTP failures per second','errors','reqps')]):
    panels.append(dict(id=i+1,title=title,type='timeseries',datasource=dict(type='prometheus',uid='prom'),targets=[dict(refId='A',expr='specpilot_'+metric,legendFormat='{{target}}')],gridPos=dict(x=i%2*12,y=i//2*7,w=12,h=7),fieldConfig=dict(defaults=dict(unit=unit),overrides=[])))
dashboard=json.dumps(dict(title='SpecPilot workload and availability',uid='specpilot',schemaVersion=39,refresh='5s',time={'from':'now-15m','to':'now'},panels=panels),indent=2)
config('charts','dashboard.json',dashboard)
deploy('grafana','grafana/grafana:11.6.0',3000,'/api/health','320Mi',env=dict(GF_SECURITY_ADMIN_PASSWORD=None,GF_ANALYTICS_REPORTING_ENABLED='false'),mounts={'sources':'/etc/grafana/provisioning/datasources','providers':'/etc/grafana/provisioning/dashboards','charts':'/dashboards'})
save('monitor.yaml')

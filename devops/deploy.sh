#!/usr/bin/env bash
set -euo pipefail
k(){ kubectl -n specpilot "$@"; }
# Jenkins and the single-node Docker-driver Minikube share this EC2 host.
# Preload the tags without copying Docker Hub write credentials to the cluster.
for tag in backend-$BUILD_NUMBER frontend-$BUILD_NUMBER ai-service-$BUILD_NUMBER frontend-4; do
  ref="rahilahmad/specpilot:$tag"
  docker image inspect "$ref" >/dev/null 2>&1 || continue
  docker save "$ref" | docker exec -i minikube ctr -n k8s.io images import -
done
if ! k get secret lab-runtime -o name --ignore-not-found | grep -q lab-runtime; then
  pass=$(openssl rand -hex 32)
  {
    echo "MONGO_INITDB_ROOT_PASSWORD=$pass"
    echo "MONGO_URI=mongodb://lab:$pass@mongo:27017/specpilot?authSource=admin"
    for key in JWT_SECRET OTP_SECRET AI_SERVICE_SECRET GF_SECURITY_ADMIN_PASSWORD; do echo "$key=$(openssl rand -hex 48)"; done
  } | k create secret generic lab-runtime --from-env-file=/dev/stdin
  k label secret lab-runtime lab=specpilot
fi
touch reports/deployment-started
sed -e "s/frontend-BUILD_TAG_HERE/frontend-4/g" -e "s/BUILD_TAG_HERE/$BUILD_NUMBER/g" devops/app.yaml | k apply -f -
for name in mongo backend frontend ai-service; do
  if ! k rollout status deployment/$name --timeout=480s; then
    k get pods -l lab=specpilot
    k get events --sort-by=.lastTimestamp | tail -15
    exit 1
  fi
done
k get deploy,pod,pvc,svc,hpa -l lab=specpilot -o wide | tee reports/baseline.txt
# The Service route can lag behind the first successful pod readiness probe.
for attempt in {1..20}; do
  if k exec deployment/backend -- node -e 'fetch("http://ai-service:8000/health",{signal:AbortSignal.timeout(4000)}).then(async r=>{if(!r.ok)process.exit(1);console.log(await r.text())}).catch(()=>process.exit(1))'; then
    exit 0
  fi
  echo "Waiting for backend to AI service routing ($attempt/20)"
  sleep 2
done
exit 1

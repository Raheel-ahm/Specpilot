#!/usr/bin/env bash
set -euo pipefail
k(){ kubectl -n specpilot "$@"; }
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
for name in mongo backend frontend ai-service; do k rollout status deployment/$name --timeout=480s; done
k get deploy,pod,pvc,svc,hpa -l lab=specpilot -o wide | tee reports/baseline.txt
k exec deployment/backend -- node -e 'fetch("http://ai-service:8000/health").then(async r=>{if(!r.ok)process.exit(1);console.log(await r.text())})'

#!/usr/bin/env bash
set -euo pipefail
exec > >(tee reports/recovery.txt) 2>&1
k(){ kubectl -n specpilot "$@"; }
probe(){ k exec deployment/backend -- node -e 'fetch("http://frontend/api/health",{signal:AbortSignal.timeout(5000)}).then(r=>{console.log(Date.now(),r.status);if(!r.ok)process.exit(1)})'; }
probe
old=$(k get pod -l app=frontend -o jsonpath='{.items[0].metadata.name}')
k get pods -l app=frontend
k delete pod "$old" --wait=false
for i in {1..40}; do
  if [ "$(k get pod -l app=frontend --field-selector=status.phase=Running -o name | grep -v "$old" | wc -l)" -ge 2 ]; then break; fi
  sleep 2
done
k wait --for=delete pod/"$old" --timeout=90s
k wait --for=condition=Ready pod -l app=frontend --timeout=120s
k get pods -l app=frontend
probe
k set image deployment/frontend frontend=rahilahmad/specpilot:frontend-$BUILD_NUMBER
k rollout status deployment/frontend --timeout=240s &
pid=$!
errors=0
while kill -0 "$pid" 2>/dev/null; do probe || errors=$((errors+1)); sleep 1; done
wait "$pid"
k rollout history deployment/frontend
sleep 3
probe
k exec deployment/backend -- node -e 'fetch("http://frontend/version.txt").then(r=>r.text()).then(t=>{console.log("Served version",t.trim());if(t.trim()!==process.argv[1])process.exit(1)})' "$BUILD_NUMBER"
echo "Failed rolling update probes: $errors"
test "$errors" = 0

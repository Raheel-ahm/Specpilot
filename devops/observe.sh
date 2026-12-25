#!/usr/bin/env bash
set -euo pipefail
k(){ kubectl -n specpilot "$@"; }
k apply -f devops/monitor.yaml
for name in pushgateway prometheus grafana; do k rollout status deployment/$name --timeout=360s; done
trap 'jobs -pr | xargs -r kill || true' EXIT
kubectl -n specpilot port-forward svc/frontend 18090:80 >reports/web.log 2>&1 &
kubectl -n specpilot port-forward svc/pushgateway 19091:9091 >reports/gateway.log 2>&1 &
kubectl -n specpilot port-forward svc/grafana 13000:3000 >reports/grafana.log 2>&1 &
kubectl -n specpilot port-forward svc/prometheus 19090:9090 >reports/prom.log 2>&1 &
sleep 4
curl -fsS http://127.0.0.1:18090/api/health
echo normal >reports/phase
python3 devops/metrics.py >reports/samples.txt 2>&1 &
tool(){ docker run --rm --network host --user "$(id -u):$(id -g)" -v "$PWD/reports:/reports" "$@"; }
image=specpilot-ci-$BUILD_NUMBER-tools
for phase in normal increased sustained; do
  case $phase in normal) users=1; duration=25;; increased) users=15; duration=55;; sustained) users=15; duration=35;; esac
  echo "$phase" >reports/phase
  tool "$image" locust --headless -H http://127.0.0.1:18090 -u "$users" -r 5 -t "${duration}s" --csv "/reports/$phase" --html "/reports/$phase.html" --only-summary
  k get hpa,deploy -l lab=specpilot | tee "reports/$phase.txt"
done
sleep 7
k get events --field-selector reason=SuccessfulRescale -o wide | tee reports/scaling.txt
curl -fsSG http://127.0.0.1:19090/api/v1/query --data-urlencode 'query=specpilot_ready' >reports/prometheus.json
python3 -c "import json; assert json.load(open('reports/prometheus.json'))['data']['result']"
GF_PASS=$(k get secret lab-runtime -o jsonpath='{.data.GF_SECURITY_ADMIN_PASSWORD}' | base64 -d)
export GF_PASS
tool -e GF_PASS "$image" python dashboard.py

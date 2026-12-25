from locust import HttpUser, task, between

class SpecPilot(HttpUser):
    wait_time = between(0.03, 0.08)

    @task
    def database_health(self):
        with self.client.get('/api/health',timeout=4,catch_response=True) as r:
            if r.status_code != 200 or '"connected"' not in (r.text or ''):
                r.failure('API or database unavailable')

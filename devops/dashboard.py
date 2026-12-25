import os,time
from smoke import browser,By,WebDriverWait
d=browser()
try:
    d.get('http://127.0.0.1:13000/login')
    w=WebDriverWait(d,35)
    w.until(lambda x:x.find_element(By.NAME,'user')).send_keys('admin')
    d.find_element(By.NAME,'password').send_keys(os.environ['GF_PASS'])
    d.find_element(By.CSS_SELECTOR,'button[type=submit]').click()
    w.until(lambda x:'/login' not in x.current_url)
    d.get('http://127.0.0.1:13000/d/specpilot/specpilot?from=now-5m&to=now&kiosk')
    w.until(lambda x:'Pod CPU' in x.find_element(By.TAG_NAME,'body').text)
    time.sleep(7)
    d.save_screenshot('/reports/grafana.png')
finally:
    d.quit()

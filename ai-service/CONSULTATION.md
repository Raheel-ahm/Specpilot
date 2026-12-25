# Local Qwen consultation

From D:\SpecPilot, start the internal model service in PowerShell with one worker.

```powershell
.\.venv-model1\Scripts\python.exe -m uvicorn app.main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

Use ai-service/requirements.txt for a fresh environment. The default consultation model is Qwen2.5-1.5B-Instruct Q4_K_M. The first inference starts one private llama.cpp worker on a random loopback port. It stays warm until FastAPI shuts down.

The following files are local to this checkout and excluded from Git. For a fresh Windows setup, place the official Qwen Q4_K_M GGUF at `.qwen-local/model.gguf` relative to the repository root and extract the llama.cpp CPU x64 release into `.qwen-local/runtime/` with llama-server.exe and its DLLs together. The tested build is b13267. No separate server command is needed.

If the worker is missing, fails, or returns no usable question after two attempts, the service retries the request with the original Transformers model under `model1-local/qwen2.5-1.5b-instruct`. Set `QWEN_MODEL_DIR` to override that directory. Set `QWEN_BACKEND=original` in ai-service/.env and restart FastAPI to force the original model. Remove that override to restore Q4. The 120-second Express timeout still applies across both attempts.

Keep FastAPI private. Configure the same AI_SERVICE_SECRET of at least 24 characters in backend/.env and ai-service/.env. Express supplies it to FastAPI on the server.

In a second PowerShell window from D:\SpecPilot, start Express with the existing backend .env, working MongoDB connection and AI_SERVICE_URL=http://127.0.0.1:8000.

```powershell
Set-Location backend
npm start
```

Start the frontend with `npm run dev` from frontend. Sign in as an assigned client and open AI Consultation at /client/dashboard/consultation. The developer preview uses fixtures only.

## Message contract

Send X-SpecPilot-Portal set to client. GET /api/consultation?projectId=<id> lists the current client's sessions for that project, newest first.

POST /api/consultation/message with the signed-in client's session cookie, CSRF cookie and matching X-CSRF-Token header. Use the project **id** from /api/client/auth/me (MongoDB ObjectId), not the human-readable project code.

```json
{"projectId":"507f1f77bcf86cd799439011","message":"I want an online shoe store."}
```

A successful response contains success, consultationId and reply. Include consultationId alongside projectId and message for every subsequent turn. Omitting it starts another conversation. Send one request at a time. Messages are limited to 2,000 characters. Express saves both turns together after successful inference. Concurrent edits can return 409. Retry later on 503 or 504.

Express sends up to six pairs to POST /ai/consultation/question. Longer chats include the opening substantive exchange and five recent pairs. The Python service prunes older pairs to fit a 4,096-token input budget. Replies have a 100-token limit. Every project uses app/prompts/master.txt. The script in app/ml/qwen.py guides the topic and retries a repeated or incomplete question once. No structured requirements extraction runs here.

## Test without a real database

With FastAPI running, from backend use the following in a separate PowerShell session. This exercises Express middleware and the actual model with mocked database methods.

```powershell
$env:TEST_LOCAL_QWEN = '1'
node --env-file=.env --test tests/consultation.test.cjs
```

Without TEST_LOCAL_QWEN the test also mocks inference.

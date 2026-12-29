const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Pin, X-Webhook-Secret",
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...CORS_HEADERS },
  });
}

function isAuthorizedAdmin(request, env) {
  const pin = request.headers.get("X-Admin-Pin") || "";
  return Boolean(env.ADMIN_PIN) && pin === env.ADMIN_PIN;
}

async function triggerRepoDispatch(env, repoName, eventType, clientPayload) {
  const owner = env.GITHUB_OWNER;
  const pat = env.GITHUB_PAT;
  if (!owner || !pat) {
    throw new Error("GITHUB_OWNER atau GITHUB_PAT belum dikonfigurasi di Worker secrets.");
  }

  const res = await fetch(`https://api.github.com/repos/${owner}/${repoName}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${pat}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "AutoStream-Control-Worker",
    },
    body: JSON.stringify({
      event_type: eventType,
      client_payload: clientPayload,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Dispatch ${repoName} (${eventType}) gagal [${res.status}]: ${text}`);
  }
}

async function appendLog(env, projectId, step, status, message) {
  await env.DB.prepare(
    "INSERT INTO project_logs (project_id, step, status, message) VALUES (?1, ?2, ?3, ?4)"
  )
    .bind(projectId, step, status, String(message || "").slice(0, 1500))
    .run();
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === "/health" && request.method === "GET") {
        return jsonResponse({ ok: true, service: "autostream-control-worker" });
      }

      if (path === "/webhook" && request.method === "POST") {
        const secret = request.headers.get("X-Webhook-Secret") || "";
        if (!env.WEBHOOK_SECRET || secret !== env.WEBHOOK_SECRET) {
          return jsonResponse({ error: "Unauthorized webhook" }, 401);
        }

        const body = await request.json();
        const projectId = String(body.project_id || "").trim();
        const step = String(body.step || "").trim().toUpperCase();
        const status = String(body.status || "").trim().toUpperCase();
        const payload = body.payload || {};
        const errorLog = String(body.error_log || "");

        if (!projectId || !step || !status) {
          return jsonResponse({ error: "project_id, step, dan status wajib ada" }, 400);
        }

        const project = await env.DB.prepare("SELECT * FROM projects WHERE id = ?1")
          .bind(projectId)
          .first();

        if (!project) {
          await appendLog(env, projectId, step, status, `Project tidak ditemukan. Payload: ${JSON.stringify(payload).slice(0, 500)}`);
          return jsonResponse({ ok: true, warning: "project_not_found_logged" });
        }

        if (status === "FAILED") {
          await env.DB.prepare(
            "UPDATE projects SET status = 'FAILED', current_step = ?2, last_error = ?3, updated_at = datetime('now') WHERE id = ?1"
          )
            .bind(projectId, step, errorLog.slice(0, 1500))
            .run();
          await appendLog(env, projectId, step, "FAILED", errorLog);
          return jsonResponse({ ok: true, status: "FAILED" });
        }

        if (step === "ANALYSIS" && status === "SUCCESS") {
          const analysisJson = JSON.stringify(payload.analysis_json || {});
          const gdriveFolderId = payload.gdrive_folder_id || project.gdrive_folder_id || "";
          await env.DB.prepare(
            "UPDATE projects SET analysis_json = ?2, gdrive_folder_id = ?3, status = 'SCRIPTING', current_step = 'SCRIPTING', last_error = '', updated_at = datetime('now') WHERE id = ?1"
          )
            .bind(projectId, analysisJson, gdriveFolderId)
            .run();
          await appendLog(env, projectId, "ANALYSIS", "SUCCESS", "Analisis selesai, memicu scripter.");
          await triggerRepoDispatch(env, env.REPO_SCRIPTER || "autostream-2-scripter", "start_scripting", {
            project_id: projectId,
            analysis_json: payload.analysis_json || {},
            gdrive_folder_id: gdriveFolderId,
          });
        } else if (step === "SCRIPTING" && status === "SUCCESS") {
          const scriptJson = JSON.stringify(payload.script_json || {});
          const gdriveFolderId = payload.gdrive_folder_id || project.gdrive_folder_id || "";
          await env.DB.prepare(
            "UPDATE projects SET script_json = ?2, gdrive_folder_id = ?3, status = 'EDITING', current_step = 'EDITING', last_error = '', updated_at = datetime('now') WHERE id = ?1"
          )
            .bind(projectId, scriptJson, gdriveFolderId)
            .run();
          await appendLog(env, projectId, "SCRIPTING", "SUCCESS", "Script selesai, memicu editor.");
          await triggerRepoDispatch(env, env.REPO_EDITOR || "autostream-3-editor", "start_editing", {
            project_id: projectId,
            script_json: payload.script_json || {},
            gdrive_folder_id: gdriveFolderId,
          });
        } else if (step === "EDITING" && status === "SUCCESS") {
          const gdriveFolderId = payload.gdrive_folder_id || project.gdrive_folder_id || "";
          await env.DB.prepare(
            "UPDATE projects SET gdrive_folder_id = ?2, status = 'PUBLISHING', current_step = 'PUBLISHING', last_error = '', updated_at = datetime('now') WHERE id = ?1"
          )
            .bind(projectId, gdriveFolderId)
            .run();
          await appendLog(env, projectId, "EDITING", "SUCCESS", `Video siap (${payload.video_size_bytes || 0} bytes), memicu publisher.`);
          await triggerRepoDispatch(env, env.REPO_PUBLISHER || "autostream-4-publisher", "start_publishing", {
            project_id: projectId,
            title: project.title,
            description: project.topic || "",
            privacy_status: "private",
            gdrive_folder_id: gdriveFolderId,
          });
        } else if (step === "PUBLISHING" && status === "SUCCESS") {
          const videoId = payload.youtube_video_id || "";
          const ytUrl = payload.youtube_url || "";
          await env.DB.prepare(
            "UPDATE projects SET youtube_video_id = ?2, youtube_url = ?3, status = 'PUBLISHED', current_step = 'DONE', last_error = '', updated_at = datetime('now') WHERE id = ?1"
          )
            .bind(projectId, videoId, ytUrl)
            .run();
          await appendLog(env, projectId, "PUBLISHING", "SUCCESS", `Published: ${ytUrl || videoId}`);
        }

        return jsonResponse({ ok: true });
      }

      // Endpoint PWA (dilindungi ADMIN_PIN)
      if (!isAuthorizedAdmin(request, env)) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }

      if (path === "/api/projects" && request.method === "GET") {
        const rows = await env.DB.prepare(
          "SELECT * FROM projects ORDER BY updated_at DESC LIMIT 50"
        ).all();
        return jsonResponse({ projects: rows.results || [] });
      }

      if (path === "/api/projects" && request.method === "POST") {
        const body = await request.json();
        const id = `proj-${Date.now()}`;
        const title = String(body.title || "AutoStream Project").trim();
        const mode = String(body.mode || "MANUAL_TOPIC").trim();
        const topic = String(body.topic || "").trim();
        const referenceUrl = String(body.reference_url || "").trim();
        const gdriveFolderId = String(body.gdrive_folder_id || "").trim();

        await env.DB.prepare(
          `INSERT INTO projects (id, title, mode, topic, reference_url, gdrive_folder_id, status, current_step)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'ANALYZING', 'ANALYSIS')`
        )
          .bind(id, title, mode, topic, referenceUrl, gdriveFolderId)
          .run();

        await appendLog(env, id, "INIT", "STARTED", `Mode: ${mode}`);
        await triggerRepoDispatch(env, env.REPO_ANALYZER || "autostream-1-analyzer", "start_analysis", {
          project_id: id,
          mode,
          topic,
          reference_url: referenceUrl,
          gdrive_folder_id: gdriveFolderId,
        });

        return jsonResponse({ ok: true, id }, 201);
      }

      if (path === "/api/logs" && request.method === "GET") {
        const projectId = url.searchParams.get("project_id") || "";
        const rows = projectId
          ? await env.DB.prepare("SELECT * FROM project_logs WHERE project_id = ?1 ORDER BY id DESC LIMIT 100").bind(projectId).all()
          : await env.DB.prepare("SELECT * FROM project_logs ORDER BY id DESC LIMIT 100").all();
        return jsonResponse({ logs: rows.results || [] });
      }

      return jsonResponse({ error: "Not found" }, 404);
    } catch (err) {
      return jsonResponse({ error: err.message || "Internal error" }, 500);
    }
  },
};

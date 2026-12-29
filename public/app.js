const $ = (id) => document.getElementById(id);

function getAuth() {
  return {
    workerUrl: ($("workerUrl").value || localStorage.getItem("as_worker_url") || "").replace(/\/+$/, ""),
    adminPin: $("adminPin").value || localStorage.getItem("as_admin_pin") || "",
  };
}

async function api(path, options = {}) {
  const { workerUrl, adminPin } = getAuth();
  if (!workerUrl || !adminPin) throw new Error("Isi Worker URL dan ADMIN_PIN terlebih dahulu.");
  const res = await fetch(`${workerUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "X-Admin-Pin": adminPin,
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function loadAll() {
  try {
    const [projData, logData] = await Promise.all([api("/api/projects"), api("/api/logs")]);
    const list = $("projectsList");
    const projects = projData.projects || [];
    if (!projects.length) {
      list.innerHTML = '<div class="muted">Belum ada proyek.</div>';
    } else {
      list.innerHTML = projects.map((p) => `
        <div class="item">
          <div>
            <strong>${p.title}</strong> <span class="muted">(${p.id})</span><br/>
            <span class="muted">Mode: ${p.mode} · Step: ${p.current_step}</span>
            ${p.youtube_url ? `<br/><a href="${p.youtube_url}" target="_blank" style="color:#60a5fa;">${p.youtube_url}</a>` : ""}
            ${p.last_error ? `<br/><span style="color:#f87171;">${p.last_error}</span>` : ""}
          </div>
          <span class="badge">${p.status}</span>
        </div>
      `).join("");
    }
    $("logsBox").textContent = JSON.stringify(logData.logs || [], null, 2);
  } catch (err) {
    $("logsBox").textContent = `Error: ${err.message}`;
  }
}

$("saveAuth").addEventListener("click", () => {
  localStorage.setItem("as_worker_url", $("workerUrl").value.trim());
  localStorage.setItem("as_admin_pin", $("adminPin").value);
  loadAll();
});

$("refreshBtn").addEventListener("click", loadAll);

$("createBtn").addEventListener("click", async () => {
  try {
    await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        title: $("title").value.trim(),
        mode: $("mode").value,
        topic: $("topic").value.trim(),
        reference_url: $("referenceUrl").value.trim(),
        gdrive_folder_id: $("gdriveFolderId").value.trim(),
      }),
    });
    await loadAll();
  } catch (err) {
    alert(err.message);
  }
});

$("workerUrl").value = localStorage.getItem("as_worker_url") || "";
$("adminPin").value = localStorage.getItem("as_admin_pin") || "";
if ($("workerUrl").value && $("adminPin").value) loadAll();

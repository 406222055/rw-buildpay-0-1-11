const state = {
  data: null,
  selectedProjectId: "",
  selectedUserId: "u-contractor",
  currentView: "ledger",
  reconResult: null
};

const els = {
  stats: document.querySelector("#stats"),
  roleSelect: document.querySelector("#roleSelect"),
  projectList: document.querySelector("#projectList"),
  projectSummary: document.querySelector("#projectSummary"),
  flow: document.querySelector("#flow"),
  updatedAt: document.querySelector("#updatedAt"),
  timeline: document.querySelector("#timeline"),
  toast: document.querySelector("#toast"),
  reloadBtn: document.querySelector("#reloadBtn"),
  progressForm: document.querySelector("#progressForm"),
  acceptanceForm: document.querySelector("#acceptanceForm"),
  reviewForm: document.querySelector("#reviewForm"),
  settlementForm: document.querySelector("#settlementForm"),
  payForm: document.querySelector("#payForm"),
  reconType: document.querySelector("#reconType"),
  reconMonth: document.querySelector("#reconMonth"),
  reconMonthLabel: document.querySelector("#reconMonthLabel"),
  reconQuarter: document.querySelector("#reconQuarter"),
  reconQuarterLabel: document.querySelector("#reconQuarterLabel"),
  reconQueryBtn: document.querySelector("#reconQueryBtn"),
  reconResult: document.querySelector("#reconResult"),
  reconPeriodTitle: document.querySelector("#reconPeriodTitle"),
  reconExportBtn: document.querySelector("#reconExportBtn"),
  reconExistingWarning: document.querySelector("#reconExistingWarning"),
  reconTableBody: document.querySelector("#reconTableBody"),
  reconTableFoot: document.querySelector("#reconTableFoot"),
  reconLogsPanel: document.querySelector("#reconLogsPanel"),
  reconLogsList: document.querySelector("#reconLogsList"),
  confirmOverlay: document.querySelector("#confirmOverlay"),
  confirmTitle: document.querySelector("#confirmTitle"),
  confirmMessage: document.querySelector("#confirmMessage"),
  confirmCancel: document.querySelector("#confirmCancel"),
  confirmOk: document.querySelector("#confirmOk")
};

function money(value) {
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    maximumFractionDigits: 0
  }).format(value);
}

function dateTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function fullDateTime(value) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date(value));
}

function showToast(message, type = "info") {
  els.toast.textContent = message;
  els.toast.style.background = type === "error" ? "#9a3412" : "#111827";
  els.toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => els.toast.classList.remove("show"), 2800);
}

function currentProject() {
  return state.data?.projects.find(project => project.id === state.selectedProjectId) || state.data?.projects[0];
}

function currentUser() {
  return state.data?.users.find(user => user.id === state.selectedUserId) || state.data?.users[0];
}

async function request(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "请求失败");
  }
  return payload;
}

async function loadData(keepSelection = true) {
  state.data = await request("/api/overview");
  if (!keepSelection || !state.data.projects.some(project => project.id === state.selectedProjectId)) {
    state.selectedProjectId = state.data.projects[0]?.id || "";
  }
  render();
}

function badgeClass(status) {
  if (["accepted", "settled"].includes(status)) return "green";
  if (["acceptance_requested", "settlement_requested", "ready_acceptance"].includes(status)) return "amber";
  if (["rectifying"].includes(status)) return "red";
  return "";
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll("[data-view-section]").forEach(section => {
    section.style.display = section.dataset.viewSection === viewName ? "" : "none";
  });
  document.querySelectorAll(".nav button").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  const statsSection = document.querySelector("#stats");
  if (viewName === "reconciliation") {
    statsSection.style.display = "none";
    loadReconLogs();
  } else {
    statsSection.style.display = "";
  }
}

function renderStats() {
  const { stats } = state.data;
  els.stats.innerHTML = [
    ["项目数", stats.projectCount],
    ["合同总额", money(stats.totalContract)],
    ["已付金额", money(stats.totalPaid)],
    ["待验收", stats.pendingAcceptance],
    ["待结算", stats.pendingSettlement]
  ]
    .map(([label, value]) => `<div class="stat"><span>${label}</span><strong>${value}</strong></div>`)
    .join("");
}

function renderUsers() {
  els.roleSelect.innerHTML = state.data.users
    .map(user => `<option value="${user.id}">${user.name}｜${user.title}</option>`)
    .join("");
  els.roleSelect.value = state.selectedUserId;
}

function renderProjectList() {
  els.projectList.innerHTML = state.data.projects
    .map(project => {
      const active = project.id === state.selectedProjectId ? " active" : "";
      return `
        <button class="project-card${active}" type="button" data-project-id="${project.id}">
          <strong>${project.name}</strong>
          <div class="project-meta">
            <span>${project.code} · ${project.owner}</span>
            <span class="badge ${badgeClass(project.status)}">${project.statusText}</span>
            <span>${project.stage} · ${project.progress}%</span>
          </div>
        </button>
      `;
    })
    .join("");
}

function renderSummary(project) {
  els.projectSummary.innerHTML = `
    <div class="summary-grid">
      <div class="summary-main">
        <h2>${project.name}</h2>
        <p>${project.code} · ${project.contractor} · ${project.supervisor}</p>
        <div class="progress-bar"><div class="progress-fill" style="width:${project.progress}%"></div></div>
      </div>
      <div class="mini"><span>合同金额</span><strong>${money(project.contractAmount)}</strong></div>
      <div class="mini"><span>已支付</span><strong>${money(project.paidAmount)}</strong></div>
      <div class="mini"><span>截止日期</span><strong>${project.deadline}</strong></div>
    </div>
  `;
  els.updatedAt.textContent = `更新于 ${dateTime(project.updatedAt)}`;
}

function renderFlow(project) {
  const indexByStatus = {
    in_progress: 0,
    ready_acceptance: 1,
    acceptance_requested: 1,
    rectifying: 0,
    accepted: 2,
    settlement_requested: 3,
    settled: 4
  };
  const activeIndex = indexByStatus[project.status] ?? 0;
  const steps = ["施工进度", "申请验收", "验收通过", "申请结算", "完成结算"];
  els.flow.innerHTML = steps
    .map((name, index) => {
      const cls = index < activeIndex ? "done" : index === activeIndex ? "current" : "";
      return `<div class="flow-step ${cls}"><span>步骤 ${index + 1}</span><strong>${name}</strong></div>`;
    })
    .join("");
}

function renderTimeline(project) {
  const events = [...project.events].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  els.timeline.innerHTML = `
    <div class="timeline">
      ${events
        .map(event => `
          <div class="event">
            <strong>${event.type}</strong>
            <p>${event.actor}：${event.message}</p>
            <time>${dateTime(event.createdAt)}</time>
          </div>
        `)
        .join("")}
    </div>
  `;
}

function setFormDisabled(form, disabled) {
  form.setAttribute("aria-disabled", disabled ? "true" : "false");
  [...form.elements].forEach(element => {
    if (element.tagName !== "BUTTON") return;
    element.disabled = disabled;
  });
}

function renderForms(project) {
  els.progressForm.progress.value = project.progress;
  els.progressForm.stage.value = project.stage;
  els.progressForm.summary.value = "";
  els.progressForm.blockers.value = "";

  els.acceptanceForm.scope.value = project.name;
  els.acceptanceForm.evidence.value = "";
  els.reviewForm.comment.value = "";
  els.settlementForm.requestedAmount.value = Math.max(project.contractAmount - project.paidAmount, 1);
  els.settlementForm.deduction.value = 0;
  els.settlementForm.reason.value = "";
  els.payForm.payComment.value = "";

  const hasPendingAcceptance = project.acceptanceRequests.some(item => item.status === "pending");
  const hasApprovedAcceptance = project.acceptanceRequests.some(item => item.status === "approved");
  const hasPendingSettlement = project.settlementRequests.some(item => item.status === "pending");
  const hasPaidSettlement = project.settlementRequests.some(item => item.status === "paid");

  setFormDisabled(els.progressForm, project.status === "settled");
  setFormDisabled(els.acceptanceForm, project.progress < 100 || hasPendingAcceptance || hasApprovedAcceptance);
  setFormDisabled(els.reviewForm, !hasPendingAcceptance);
  setFormDisabled(els.settlementForm, !hasApprovedAcceptance || hasPendingSettlement || hasPaidSettlement);
  setFormDisabled(els.payForm, !hasPendingSettlement);
}

function renderReconResult() {
  if (!state.reconResult) {
    els.reconResult.style.display = "none";
    return;
  }
  const { items, totals, periodLabel, existingExport } = state.reconResult;
  els.reconResult.style.display = "";
  els.reconPeriodTitle.textContent = periodLabel + " 对账单";

  if (existingExport) {
    els.reconExistingWarning.style.display = "";
    els.reconExistingWarning.innerHTML =
      `<strong>重复导出提示</strong>：该周期已于 ${fullDateTime(existingExport.exportedAt)} 由 ${existingExport.exportedBy} 导出过，项目数 ${existingExport.projectCount}，实付合计 ${money(existingExport.totalFinalAmount)}。再次导出将覆盖原记录。`;
  } else {
    els.reconExistingWarning.style.display = "none";
  }

  if (items.length === 0) {
    els.reconTableBody.innerHTML = `<tr><td colspan="8" class="recon-empty">该周期内无已结算项目</td></tr>`;
    els.reconTableFoot.innerHTML = "";
    els.reconExportBtn.disabled = true;
    return;
  }

  els.reconExportBtn.disabled = false;
  els.reconTableBody.innerHTML = items.map(item => `
    <tr>
      <td>${item.projectCode}</td>
      <td>${item.projectName}</td>
      <td>${item.contractor}</td>
      <td class="num">${money(item.contractAmount)}</td>
      <td class="num">${money(item.settlementAmount)}</td>
      <td class="num">${money(item.deduction)}</td>
      <td class="num">${money(item.finalAmount)}</td>
      <td>${item.paidBy}</td>
    </tr>
  `).join("");

  els.reconTableFoot.innerHTML = `
    <tr>
      <td colspan="3"><strong>合计</strong></td>
      <td class="num"><strong>${money(totals.contractAmount)}</strong></td>
      <td class="num"><strong>${money(totals.settlementAmount)}</strong></td>
      <td class="num"><strong>${money(totals.deduction)}</strong></td>
      <td class="num"><strong>${money(totals.finalAmount)}</strong></td>
      <td></td>
    </tr>
  `;
}

async function loadReconLogs() {
  try {
    const result = await request("/api/reconciliation/logs");
    renderReconLogs(result.logs);
  } catch (error) {
    els.reconLogsList.innerHTML = `<p class="recon-empty">加载导出记录失败</p>`;
  }
}

function renderReconLogs(logs) {
  if (!logs || logs.length === 0) {
    els.reconLogsList.innerHTML = `<p class="recon-empty">暂无导出记录</p>`;
    return;
  }
  const sorted = [...logs].sort((a, b) => new Date(b.exportedAt) - new Date(a.exportedAt));
  els.reconLogsList.innerHTML = `
    <table class="recon-table recon-logs-table">
      <thead>
        <tr>
          <th>周期</th>
          <th>导出人</th>
          <th>导出时间</th>
          <th>项目数</th>
          <th>合同金额</th>
          <th>实付金额</th>
        </tr>
      </thead>
      <tbody>
        ${sorted.map(log => `
          <tr>
            <td>${log.periodLabel}</td>
            <td>${log.exportedBy}</td>
            <td>${fullDateTime(log.exportedAt)}</td>
            <td class="num">${log.projectCount}</td>
            <td class="num">${money(log.totalContractAmount)}</td>
            <td class="num">${money(log.totalFinalAmount)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function render() {
  if (!state.data) return;
  const project = currentProject();
  renderStats();
  renderUsers();
  renderProjectList();
  renderSummary(project);
  renderFlow(project);
  renderTimeline(project);
  renderForms(project);
  renderReconResult();
}

async function postAction(path, body) {
  const payload = await request(path, {
    method: "POST",
    body: JSON.stringify(body)
  });
  state.data.projects = state.data.projects.map(project => (project.id === payload.project.id ? payload.project : project));
  render();
}

function formData(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function getReconPeriodValue() {
  if (els.reconType.value === "month") {
    return els.reconMonth.value;
  }
  return els.reconQuarter.value;
}

function showConfirm(title, message) {
  return new Promise(resolve => {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    els.confirmOverlay.style.display = "";
    const onOk = () => {
      cleanup();
      resolve(true);
    };
    const onCancel = () => {
      cleanup();
      resolve(false);
    };
    const cleanup = () => {
      els.confirmOverlay.style.display = "none";
      els.confirmOk.removeEventListener("click", onOk);
      els.confirmCancel.removeEventListener("click", onCancel);
    };
    els.confirmOk.addEventListener("click", onOk);
    els.confirmCancel.addEventListener("click", onCancel);
  });
}

async function queryReconciliation() {
  const type = els.reconType.value;
  const value = getReconPeriodValue();
  if (!value) {
    showToast("请先选择周期", "error");
    return;
  }
  try {
    const result = await request(`/api/reconciliation?type=${type}&value=${encodeURIComponent(value)}`);
    state.reconResult = result;
    renderReconResult();
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function exportReconciliation(force = false) {
  if (!state.reconResult) return;
  const { periodType, periodValue } = state.reconResult;
  const user = currentUser();
  const body = { type: periodType, value: periodValue, force, exportedBy: user.name };

  try {
    const response = await fetch("/api/reconciliation/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (response.status === 409) {
      const data = await response.json();
      const confirmed = await showConfirm(
        "重复导出提示",
        `该周期已于 ${fullDateTime(data.existingExport.exportedAt)} 由 ${data.existingExport.exportedBy} 导出过。是否继续？`
      );
      if (confirmed) {
        await exportReconciliation(true);
      }
      return;
    }

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "导出失败");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reconciliation-${periodValue}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("PDF 已导出");
    loadReconLogs();
  } catch (error) {
    showToast(error.message, "error");
  }
}

function bindEvents() {
  document.querySelectorAll(".nav button").forEach(btn => {
    btn.addEventListener("click", () => {
      const view = btn.dataset.view;
      if (view) switchView(view);
    });
  });

  els.roleSelect.addEventListener("change", event => {
    state.selectedUserId = event.target.value;
    render();
  });

  els.reloadBtn.addEventListener("click", () => {
    loadData(true).then(() => showToast("已刷新")).catch(error => showToast(error.message, "error"));
  });

  els.projectList.addEventListener("click", event => {
    const card = event.target.closest("[data-project-id]");
    if (!card) return;
    state.selectedProjectId = card.dataset.projectId;
    render();
  });

  els.progressForm.addEventListener("submit", async event => {
    event.preventDefault();
    const project = currentProject();
    const user = currentUser();
    const body = formData(els.progressForm);
    body.progress = Number(body.progress);
    body.reporter = user.name;
    try {
      await postAction(`/api/projects/${project.id}/progress`, body);
      showToast("进度已提交");
    } catch (error) {
      showToast(error.message, "error");
    }
  });

  els.acceptanceForm.addEventListener("submit", async event => {
    event.preventDefault();
    const project = currentProject();
    const user = currentUser();
    const body = formData(els.acceptanceForm);
    body.requestedBy = user.name;
    try {
      await postAction(`/api/projects/${project.id}/acceptance`, body);
      showToast("验收申请已提交");
    } catch (error) {
      showToast(error.message, "error");
    }
  });

  els.reviewForm.addEventListener("submit", async event => {
    event.preventDefault();
    const project = currentProject();
    const user = currentUser();
    const body = formData(els.reviewForm);
    body.reviewedBy = user.name;
    try {
      await postAction(`/api/projects/${project.id}/acceptance-review`, body);
      showToast("验收结论已提交");
    } catch (error) {
      showToast(error.message, "error");
    }
  });

  els.settlementForm.addEventListener("submit", async event => {
    event.preventDefault();
    const project = currentProject();
    const user = currentUser();
    const body = formData(els.settlementForm);
    body.requestedAmount = Number(body.requestedAmount);
    body.deduction = Number(body.deduction || 0);
    body.requestedBy = user.name;
    try {
      await postAction(`/api/projects/${project.id}/settlement`, body);
      showToast("结算申请已提交");
    } catch (error) {
      showToast(error.message, "error");
    }
  });

  els.payForm.addEventListener("submit", async event => {
    event.preventDefault();
    const project = currentProject();
    const user = currentUser();
    const body = formData(els.payForm);
    body.paidBy = user.name;
    try {
      await postAction(`/api/projects/${project.id}/settlement-pay`, body);
      showToast("结算已确认");
    } catch (error) {
      showToast(error.message, "error");
    }
  });

  els.reconType.addEventListener("change", () => {
    const isMonth = els.reconType.value === "month";
    els.reconMonthLabel.style.display = isMonth ? "" : "none";
    els.reconQuarterLabel.style.display = isMonth ? "none" : "";
  });

  els.reconQueryBtn.addEventListener("click", () => {
    queryReconciliation();
  });

  els.reconExportBtn.addEventListener("click", () => {
    exportReconciliation(false);
  });
}

bindEvents();
loadData(false).catch(error => showToast(error.message, "error"));

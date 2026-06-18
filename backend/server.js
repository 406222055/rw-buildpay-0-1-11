const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 4317);
const ROOT = path.resolve(__dirname, "..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const DATA_FILE = process.env.BUILDPAY_DATA_FILE || path.join(__dirname, "data", "store.json");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

const REVIEW_DECISIONS = {
  approved: "验收通过",
  rejected: "退回整改"
};

function now() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
}

function seedData() {
  const time = now();
  return {
    users: [
      { id: "u-owner", name: "林业主", role: "owner", title: "建设单位项目经理" },
      { id: "u-contractor", name: "周承包", role: "contractor", title: "施工单位负责人" },
      { id: "u-supervisor", name: "许监理", role: "supervisor", title: "监理工程师" },
      { id: "u-finance", name: "陈财务", role: "finance", title: "结算专员" }
    ],
    reconciliationLogs: [],
    projects: [
      {
        id: "p-river",
        code: "GC-2026-017",
        name: "河岸步道改造工程",
        owner: "东城建设办",
        contractor: "启明市政",
        supervisor: "正衡监理",
        contractAmount: 1280000,
        paidAmount: 384000,
        settlementAmount: 0,
        progress: 62,
        stage: "基础与铺装",
        status: "in_progress",
        statusText: "施工中",
        riskLevel: "中",
        deadline: "2026-07-22",
        updatedAt: time,
        progressReports: [
          {
            id: "r-seed-1",
            progress: 62,
            stage: "基础与铺装",
            summary: "主路基层完成，亲水平台钢构安装完成 70%。",
            blockers: "夜间噪声审批未批复，西侧铺装班组暂缓进场。",
            reporter: "周承包",
            createdAt: time
          }
        ],
        acceptanceRequests: [],
        settlementRequests: [],
        events: [
          { id: makeId("e"), type: "立项", actor: "系统", message: "项目已进入施工进度跟踪。", createdAt: time }
        ]
      },
      {
        id: "p-school",
        code: "GC-2026-021",
        name: "实验小学教学楼修缮",
        owner: "城南教育局",
        contractor: "荣筑工程",
        supervisor: "信合监理",
        contractAmount: 760000,
        paidAmount: 228000,
        settlementAmount: 0,
        progress: 100,
        stage: "竣工资料",
        status: "acceptance_requested",
        statusText: "待验收",
        riskLevel: "低",
        deadline: "2026-06-29",
        updatedAt: time,
        progressReports: [
          {
            id: "r-seed-2",
            progress: 100,
            stage: "竣工资料",
            summary: "屋面防水、墙面修补和电路整理均已完成。",
            blockers: "等待建设单位组织联合验收。",
            reporter: "周承包",
            createdAt: time
          }
        ],
        acceptanceRequests: [
          {
            id: "a-seed-1",
            scope: "教学楼二至四层修缮工程",
            evidence: "竣工图、材料合格证、现场照片已提交。",
            status: "pending",
            statusText: "待验收",
            requestedBy: "周承包",
            requestedAt: time,
            reviewedBy: "",
            reviewedAt: "",
            comment: ""
          }
        ],
        settlementRequests: [],
        events: [
          { id: makeId("e"), type: "验收申请", actor: "周承包", message: "提交教学楼二至四层修缮工程验收。", createdAt: time }
        ]
      }
    ]
  };
}

function ensureStore() {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(seedData(), null, 2), "utf8");
  }
}

function readStore() {
  ensureStore();
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
}

function writeStore(store) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > 1024 * 1024) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(new Error("JSON 格式不正确"));
      }
    });
    req.on("error", reject);
  });
}

function publicProject(project) {
  const latestAcceptance = project.acceptanceRequests[project.acceptanceRequests.length - 1] || null;
  const latestSettlement = project.settlementRequests[project.settlementRequests.length - 1] || null;
  return {
    ...project,
    latestAcceptance,
    latestSettlement,
    unpaidAmount: Math.max(project.contractAmount - project.paidAmount, 0)
  };
}

function findProject(store, id) {
  return store.projects.find(project => project.id === id);
}

function refreshProjectStatus(project) {
  const latestAcceptance = project.acceptanceRequests[project.acceptanceRequests.length - 1];
  const latestSettlement = project.settlementRequests[project.settlementRequests.length - 1];

  if (latestSettlement?.status === "paid") {
    project.status = "settled";
    project.statusText = "已结算";
    return;
  }
  if (latestSettlement?.status === "pending") {
    project.status = "settlement_requested";
    project.statusText = "待结算";
    return;
  }
  if (latestAcceptance?.status === "approved") {
    project.status = "accepted";
    project.statusText = "验收通过";
    return;
  }
  if (latestAcceptance?.status === "pending") {
    project.status = "acceptance_requested";
    project.statusText = "待验收";
    return;
  }
  if (latestAcceptance?.status === "rejected") {
    project.status = "rectifying";
    project.statusText = "整改中";
    return;
  }
  project.status = project.progress >= 100 ? "ready_acceptance" : "in_progress";
  project.statusText = project.progress >= 100 ? "可申请验收" : "施工中";
}

function appendEvent(project, type, actor, message) {
  project.events.unshift({
    id: makeId("e"),
    type,
    actor,
    message,
    createdAt: now()
  });
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${label}不能为空`);
  }
  return value.trim();
}

function requireNumber(value, label, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`${label}必须在 ${min} 到 ${max} 之间`);
  }
  return number;
}

function parsePeriod(type, value) {
  if (type === "month") {
    const match = value.match(/^(\d{4})-(\d{2})$/);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return null;
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 1);
    return { start, end, label: `${year}年${month}月` };
  }
  if (type === "quarter") {
    const match = value.match(/^(\d{4})-Q(\d)$/);
    if (!match) return null;
    const year = Number(match[1]);
    const q = Number(match[2]);
    if (q < 1 || q > 4) return null;
    const startMonth = (q - 1) * 3;
    const start = new Date(year, startMonth, 1);
    const end = new Date(year, startMonth + 3, 1);
    return { start, end, label: `${year}年第${q}季度` };
  }
  return null;
}

function collectSettledProjects(projects, periodInfo) {
  const result = [];
  for (const project of projects) {
    const paidSettlements = project.settlementRequests.filter(s => s.status === "paid");
    for (const settlement of paidSettlements) {
      const paidAt = new Date(settlement.paidAt);
      if (paidAt >= periodInfo.start && paidAt < periodInfo.end) {
        result.push({
          projectId: project.id,
          projectCode: project.code,
          projectName: project.name,
          contractor: project.contractor,
          owner: project.owner,
          contractAmount: project.contractAmount,
          settlementAmount: settlement.requestedAmount,
          deduction: settlement.deduction,
          finalAmount: settlement.finalAmount,
          paidAt: settlement.paidAt,
          paidBy: settlement.paidBy
        });
      }
    }
  }
  return result;
}

function buildPdf(periodInfo, items) {
  const totalContract = items.reduce((s, i) => s + i.contractAmount, 0);
  const totalSettlement = items.reduce((s, i) => s + i.settlementAmount, 0);
  const totalDeduction = items.reduce((s, i) => s + i.deduction, 0);
  const totalFinal = items.reduce((s, i) => s + i.finalAmount, 0);

  const COL_X = [40, 130, 230, 310, 380, 440];
  const COL_W = [90, 100, 80, 70, 60, 100];
  const HEADER_H = 24;
  const ROW_H = 20;
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN_TOP = 60;
  const HEADER_LABELS = ["项目编号", "项目名称", "合同金额", "结算金额", "扣减", "实付金额"];

  function moneyStr(v) {
    return v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  const objects = [];
  let objId = 1;
  const fontId = objId++;
  objects.push(`${fontId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj`);
  const fontId2 = objId++;
  objects.push(`${fontId2} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj`);

  const pages = [];
  let pageItems = [...items];
  let pageIndex = 0;

  while (pageItems.length > 0 || pageIndex === 0) {
    const maxRows = Math.floor((PAGE_H - MARGIN_TOP - 120) / ROW_H);
    const currentChunk = pageItems.splice(0, Math.max(maxRows - 3, 5));
    const streamLines = [];

    streamLines.push("BT");
    streamLines.push(`/F2 16 Tf`);
    streamLines.push(`1 0 0 1 ${PAGE_W / 2 - 90} ${PAGE_H - 40} Tm`);
    streamLines.push(`(Financial Reconciliation) Tj`);
    streamLines.push(`/F2 12 Tf`);
    streamLines.push(`0 -22 Td`);
    streamLines.push(`(Period: ${periodInfo.label}) Tj`);
    streamLines.push("ET");

    let y = PAGE_H - MARGIN_TOP - 20;

    streamLines.push("BT");
    streamLines.push(`/F2 9 Tf`);
    for (let col = 0; col < HEADER_LABELS.length; col++) {
      streamLines.push(`1 0 0 1 ${COL_X[col]} ${y} Tm`);
      streamLines.push(`(${HEADER_LABELS[col]}) Tj`);
    }
    streamLines.push("ET");

    streamLines.push(`0.8 0.8 0.8 rg`);
    streamLines.push(`${COL_X[0]} ${y - 3} ${PAGE_W - 80} ${HEADER_H} re f`);
    streamLines.push(`0 g`);

    y -= HEADER_H;

    for (const item of currentChunk) {
      const row = [
        item.projectCode,
        item.projectName.substring(0, 8),
        moneyStr(item.contractAmount),
        moneyStr(item.settlementAmount),
        moneyStr(item.deduction),
        moneyStr(item.finalAmount)
      ];
      streamLines.push("BT");
      streamLines.push(`/F1 8 Tf`);
      for (let col = 0; col < row.length; col++) {
        streamLines.push(`1 0 0 1 ${COL_X[col]} ${y} Tm`);
        streamLines.push(`(${row[col].replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")}) Tj`);
      }
      streamLines.push("ET");
      y -= ROW_H;
    }

    y -= 10;
    streamLines.push(`0.85 0.85 0.85 rg`);
    streamLines.push(`${COL_X[0]} ${y - 2} ${PAGE_W - 80} 2 re f`);
    streamLines.push(`0 g`);
    y -= 18;

    const summaryRow = ["合计", "", moneyStr(totalContract), moneyStr(totalSettlement), moneyStr(totalDeduction), moneyStr(totalFinal)];
    streamLines.push("BT");
    streamLines.push(`/F2 9 Tf`);
    for (let col = 0; col < summaryRow.length; col++) {
      streamLines.push(`1 0 0 1 ${COL_X[col]} ${y} Tm`);
      streamLines.push(`(${summaryRow[col]}) Tj`);
    }
    streamLines.push("ET");

    y -= 30;
    streamLines.push("BT");
    streamLines.push(`/F1 8 Tf`);
    streamLines.push(`1 0 0 1 40 ${y} Tm`);
    const exportTime = new Date().toISOString().replace("T", " ").substring(0, 19);
    streamLines.push(`(Exported: ${exportTime}  Items: ${items.length}) Tj`);
    streamLines.push("ET");

    const stream = streamLines.join("\n");
    const streamId = objId++;
    objects.push(`${streamId} 0 obj\n<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream\nendobj`);
    const pageId = objId++;
    pages.push(`${pageId} 0 obj\n<< /Type /Page /Parent PAGES_REF /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${streamId} 0 R /Resources << /Font << /F1 ${fontId} 0 R /F2 ${fontId2} 0 R >> >> >>\nendobj`);
    pageIndex++;
    if (currentChunk.length === 0) break;
  }

  const pagesId = objId++;
  const pagesObj = `${pagesId} 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => {
    const pid = fontId + 2 + i * 2 + 1;
    return `${pid} 0 R`;
  }).join(" ")}] /Count ${pages.length} >>\nendobj`;

  const correctedPages = pages.map(p => p.replace("PAGES_REF", `${pagesId} 0 R`));

  const catalogId = objId++;
  const catalogObj = `${catalogId} 0 obj\n<< /Type /Catalog /Pages ${pagesId} 0 R >>\nendobj`;

  const allObjects = [fontId, fontId2];
  let streamObjIds = [];
  for (let i = 0; i < pages.length; i++) {
    streamObjIds.push(fontId + 2 + i * 2);
    allObjects.push(fontId + 2 + i * 2);
    allObjects.push(fontId + 2 + i * 2 + 1);
  }
  allObjects.push(pagesId);
  allObjects.push(catalogId);

  const body = objects.join("\n") + "\n" + correctedPages.join("\n") + "\n" + pagesObj + "\n" + catalogObj;

  const offsets = [];
  let pos = 0;
  const header = "%PDF-1.4\n";
  pos = header.length;

  const sortedObjRefs = [];
  const objMap = new Map();
  objects.forEach((_, i) => {
    const id = i === 0 ? fontId : i === 1 ? fontId2 : streamObjIds[i - 2] || fontId;
    objMap.set(id, objects[i]);
  });

  let pdfParts = [header];
  const allObjIds = [...new Set(allObjects)].sort((a, b) => a - b);
  const objOffsets = new Map();

  for (const objContent of objects) {
    const idMatch = objContent.match(/^(\d+)/);
    if (idMatch) {
      objOffsets.set(Number(idMatch[1]), pos);
    }
    pdfParts.push(objContent + "\n");
    pos += Buffer.byteLength(objContent + "\n");
  }

  for (const pObj of correctedPages) {
    const idMatch = pObj.match(/^(\d+)/);
    if (idMatch) {
      objOffsets.set(Number(idMatch[1]), pos);
    }
    pdfParts.push(pObj + "\n");
    pos += Buffer.byteLength(pObj + "\n");
  }

  objOffsets.set(pagesId, pos);
  pdfParts.push(pagesObj + "\n");
  pos += Buffer.byteLength(pagesObj + "\n");

  objOffsets.set(catalogId, pos);
  pdfParts.push(catalogObj + "\n");
  pos += Buffer.byteLength(catalogObj + "\n");

  const xrefStart = pos;
  const xrefLines = ["xref", `0 ${catalogId + 1}`, "0000000000 65535 f \n"];
  for (let i = 1; i <= catalogId; i++) {
    const offset = objOffsets.get(i);
    if (offset !== undefined) {
      xrefLines.push(String(offset).padStart(10, "0") + " 00000 n \n");
    } else {
      xrefLines.push("0000000000 00000 f \n");
    }
  }

  pdfParts.push(xrefLines.join(""));
  pdfParts.push(`trailer\n<< /Size ${catalogId + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  return Buffer.from(pdfParts.join(""));
}

function handleReconciliationApi(req, res, pathname) {
  const store = readStore();

  if (req.method === "GET" && pathname === "/api/reconciliation") {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const type = url.searchParams.get("type") || "month";
    const value = url.searchParams.get("value") || "";
    const periodInfo = parsePeriod(type, value);
    if (!periodInfo) {
      sendError(res, 400, "周期参数不正确，月份格式 YYYY-MM，季度格式 YYYY-QN");
      return;
    }
    const items = collectSettledProjects(store.projects, periodInfo);
    const existingLog = store.reconciliationLogs.find(
      log => log.periodType === type && log.periodValue === value
    );
    sendJson(res, 200, {
      periodType: type,
      periodValue: value,
      periodLabel: periodInfo.label,
      items,
      totals: {
        contractAmount: items.reduce((s, i) => s + i.contractAmount, 0),
        settlementAmount: items.reduce((s, i) => s + i.settlementAmount, 0),
        deduction: items.reduce((s, i) => s + i.deduction, 0),
        finalAmount: items.reduce((s, i) => s + i.finalAmount, 0)
      },
      existingExport: existingLog || null
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/reconciliation/export") {
    (async () => {
      try {
        const body = await parseBody(req);
        const type = body.type || "month";
        const value = body.value || "";
        const force = body.force === true;
        const exportedBy = body.exportedBy || "";

        const periodInfo = parsePeriod(type, value);
        if (!periodInfo) {
          sendError(res, 400, "周期参数不正确");
          return;
        }

        const existingLog = store.reconciliationLogs.find(
          log => log.periodType === type && log.periodValue === value
        );

        if (existingLog && !force) {
          sendJson(res, 409, {
            warning: "该周期已有导出记录",
            existingExport: existingLog
          });
          return;
        }

        const items = collectSettledProjects(store.projects, periodInfo);
        const pdfBuffer = buildPdf(periodInfo, items);

        const logEntry = {
          id: makeId("rl"),
          periodType: type,
          periodValue: value,
          periodLabel: periodInfo.label,
          exportedBy,
          exportedAt: now(),
          projectCount: items.length,
          totalContractAmount: items.reduce((s, i) => s + i.contractAmount, 0),
          totalSettlementAmount: items.reduce((s, i) => s + i.settlementAmount, 0),
          totalDeduction: items.reduce((s, i) => s + i.deduction, 0),
          totalFinalAmount: items.reduce((s, i) => s + i.finalAmount, 0)
        };

        if (existingLog && force) {
          const idx = store.reconciliationLogs.findIndex(
            log => log.periodType === type && log.periodValue === value
          );
          if (idx >= 0) store.reconciliationLogs[idx] = logEntry;
        } else {
          store.reconciliationLogs.push(logEntry);
        }
        writeStore(store);

        const filename = `reconciliation-${value}.pdf`;
        res.writeHead(200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
          "Content-Length": pdfBuffer.length,
          "Access-Control-Allow-Origin": "*",
          "X-Reconciliation-Log-Id": logEntry.id
        });
        res.end(pdfBuffer);
      } catch (error) {
        sendError(res, 400, error.message);
      }
    })();
    return;
  }

  if (req.method === "GET" && pathname === "/api/reconciliation/logs") {
    sendJson(res, 200, { logs: store.reconciliationLogs });
    return;
  }

  return false;
}

async function handleApi(req, res, pathname) {
  const store = readStore();

  if (req.method === "GET" && pathname === "/api/overview") {
    const totalContract = store.projects.reduce((sum, item) => sum + item.contractAmount, 0);
    const totalPaid = store.projects.reduce((sum, item) => sum + item.paidAmount, 0);
    const pendingAcceptance = store.projects.filter(item => item.status === "acceptance_requested").length;
    const pendingSettlement = store.projects.filter(item => item.status === "settlement_requested").length;
    sendJson(res, 200, {
      projects: store.projects.map(publicProject),
      users: store.users,
      stats: {
        projectCount: store.projects.length,
        totalContract,
        totalPaid,
        pendingAcceptance,
        pendingSettlement,
        averageProgress: Math.round(store.projects.reduce((sum, item) => sum + item.progress, 0) / store.projects.length)
      }
    });
    return;
  }

  const match = pathname.match(/^\/api\/projects\/([^/]+)\/(progress|acceptance|acceptance-review|settlement|settlement-pay)$/);
  if (!match || req.method !== "POST") {
    sendError(res, 404, "接口不存在");
    return;
  }

  const project = findProject(store, decodeURIComponent(match[1]));
  if (!project) {
    sendError(res, 404, "项目不存在");
    return;
  }

  try {
    const body = await parseBody(req);
    const action = match[2];

    if (action === "progress") {
      if (project.status === "settled") {
        throw new Error("已结算项目不能继续上报进度");
      }
      const progress = requireNumber(body.progress, "进度", 0, 100);
      const stage = requireText(body.stage, "当前阶段");
      const summary = requireText(body.summary, "进度说明");
      const blockers = typeof body.blockers === "string" ? body.blockers.trim() : "";
      const reporter = requireText(body.reporter, "上报人");
      project.progress = progress;
      project.stage = stage;
      project.updatedAt = now();
      project.progressReports.unshift({
        id: makeId("r"),
        progress,
        stage,
        summary,
        blockers,
        reporter,
        createdAt: project.updatedAt
      });
      refreshProjectStatus(project);
      appendEvent(project, "进度上报", reporter, `更新到 ${progress}%：${summary}`);
    }

    if (action === "acceptance") {
      if (project.progress < 100) {
        throw new Error("进度未达到 100%，不能申请验收");
      }
      const pending = project.acceptanceRequests.some(item => item.status === "pending");
      if (pending) {
        throw new Error("已有待处理的验收申请");
      }
      const accepted = project.acceptanceRequests.some(item => item.status === "approved");
      if (accepted) {
        throw new Error("项目已验收通过，不能重复申请");
      }
      const scope = requireText(body.scope, "验收范围");
      const evidence = requireText(body.evidence, "验收资料");
      const requestedBy = requireText(body.requestedBy, "申请人");
      project.acceptanceRequests.push({
        id: makeId("a"),
        scope,
        evidence,
        status: "pending",
        statusText: "待验收",
        requestedBy,
        requestedAt: now(),
        reviewedBy: "",
        reviewedAt: "",
        comment: ""
      });
      refreshProjectStatus(project);
      appendEvent(project, "验收申请", requestedBy, `提交验收：${scope}`);
    }

    if (action === "acceptance-review") {
      const pending = project.acceptanceRequests.find(item => item.status === "pending");
      if (!pending) {
        throw new Error("没有待处理的验收申请");
      }
      const decision = requireText(body.decision, "验收结论");
      if (!REVIEW_DECISIONS[decision]) {
        throw new Error("验收结论只能是 approved 或 rejected");
      }
      const reviewedBy = requireText(body.reviewedBy, "验收人");
      const comment = requireText(body.comment, "验收意见");
      pending.status = decision;
      pending.statusText = REVIEW_DECISIONS[decision];
      pending.reviewedBy = reviewedBy;
      pending.reviewedAt = now();
      pending.comment = comment;
      refreshProjectStatus(project);
      appendEvent(project, REVIEW_DECISIONS[decision], reviewedBy, comment);
    }

    if (action === "settlement") {
      const accepted = project.acceptanceRequests.some(item => item.status === "approved");
      if (!accepted) {
        throw new Error("项目未验收通过，不能申请结算");
      }
      const pending = project.settlementRequests.some(item => item.status === "pending");
      if (pending) {
        throw new Error("已有待处理的结算申请");
      }
      const paid = project.settlementRequests.some(item => item.status === "paid");
      if (paid) {
        throw new Error("项目已结算，不能重复申请");
      }
      const requestedAmount = requireNumber(body.requestedAmount, "申请结算金额", 1, project.contractAmount);
      const deduction = requireNumber(body.deduction || 0, "扣减金额", 0, requestedAmount);
      const reason = requireText(body.reason, "结算说明");
      const requestedBy = requireText(body.requestedBy, "申请人");
      project.settlementRequests.push({
        id: makeId("s"),
        requestedAmount,
        deduction,
        finalAmount: requestedAmount - deduction,
        reason,
        status: "pending",
        statusText: "待结算",
        requestedBy,
        requestedAt: now(),
        paidBy: "",
        paidAt: "",
        payComment: ""
      });
      refreshProjectStatus(project);
      appendEvent(project, "结算申请", requestedBy, `申请结算 ${requestedAmount - deduction} 元。`);
    }

    if (action === "settlement-pay") {
      const pending = project.settlementRequests.find(item => item.status === "pending");
      if (!pending) {
        throw new Error("没有待确认的结算申请");
      }
      const paidBy = requireText(body.paidBy, "确认人");
      const payComment = requireText(body.payComment, "确认说明");
      pending.status = "paid";
      pending.statusText = "已结算";
      pending.paidBy = paidBy;
      pending.paidAt = now();
      pending.payComment = payComment;
      project.settlementAmount = pending.finalAmount;
      project.paidAmount = Math.min(project.contractAmount, project.paidAmount + pending.finalAmount);
      refreshProjectStatus(project);
      appendEvent(project, "结算确认", paidBy, payComment);
    }

    project.updatedAt = now();
    writeStore(store);
    sendJson(res, 200, { project: publicProject(project), statsUpdatedAt: now() });
  } catch (error) {
    sendError(res, 400, error.message);
  }
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(FRONTEND_DIR, requested));
  if (!filePath.startsWith(FRONTEND_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }
  if (url.pathname.startsWith("/api/reconciliation")) {
    const handled = handleReconciliationApi(req, res, url.pathname);
    if (handled !== false) return;
  }
  if (url.pathname.startsWith("/api/")) {
    handleApi(req, res, url.pathname).catch(error => sendError(res, 500, error.message));
    return;
  }
  serveStatic(req, res, url.pathname);
});

ensureStore();
server.listen(PORT, "127.0.0.1", () => {
  console.log(`rw-buildpay server listening at http://127.0.0.1:${PORT}`);
});

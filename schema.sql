CREATE TABLE users (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  role VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE projects (
  id VARCHAR(40) PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  owner VARCHAR(160) NOT NULL,
  contractor VARCHAR(160) NOT NULL,
  supervisor VARCHAR(160) NOT NULL,
  contract_amount DECIMAL(14, 2) NOT NULL CHECK (contract_amount >= 0),
  paid_amount DECIMAL(14, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  settlement_amount DECIMAL(14, 2) NOT NULL DEFAULT 0 CHECK (settlement_amount >= 0),
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  stage VARCHAR(120) NOT NULL,
  status VARCHAR(40) NOT NULL,
  status_text VARCHAR(80) NOT NULL,
  risk_level VARCHAR(20) NOT NULL,
  deadline DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE progress_reports (
  id VARCHAR(40) PRIMARY KEY,
  project_id VARCHAR(40) NOT NULL,
  progress INTEGER NOT NULL CHECK (progress >= 0 AND progress <= 100),
  stage VARCHAR(120) NOT NULL,
  summary TEXT NOT NULL,
  blockers TEXT,
  reporter VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_progress_project FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE acceptance_requests (
  id VARCHAR(40) PRIMARY KEY,
  project_id VARCHAR(40) NOT NULL,
  scope VARCHAR(240) NOT NULL,
  evidence TEXT NOT NULL,
  status VARCHAR(40) NOT NULL,
  status_text VARCHAR(80) NOT NULL,
  requested_by VARCHAR(80) NOT NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_by VARCHAR(80),
  reviewed_at TIMESTAMP,
  comment TEXT,
  CONSTRAINT fk_acceptance_project FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE settlement_requests (
  id VARCHAR(40) PRIMARY KEY,
  project_id VARCHAR(40) NOT NULL,
  requested_amount DECIMAL(14, 2) NOT NULL CHECK (requested_amount > 0),
  deduction DECIMAL(14, 2) NOT NULL DEFAULT 0 CHECK (deduction >= 0),
  final_amount DECIMAL(14, 2) NOT NULL CHECK (final_amount >= 0),
  reason TEXT NOT NULL,
  status VARCHAR(40) NOT NULL,
  status_text VARCHAR(80) NOT NULL,
  requested_by VARCHAR(80) NOT NULL,
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_by VARCHAR(80),
  paid_at TIMESTAMP,
  pay_comment TEXT,
  CONSTRAINT fk_settlement_project FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE project_events (
  id VARCHAR(40) PRIMARY KEY,
  project_id VARCHAR(40) NOT NULL,
  type VARCHAR(80) NOT NULL,
  actor VARCHAR(80) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_project FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE reconciliation_logs (
  id VARCHAR(40) PRIMARY KEY,
  period_type VARCHAR(10) NOT NULL,
  period_value VARCHAR(10) NOT NULL,
  period_label VARCHAR(40) NOT NULL,
  exported_by VARCHAR(80) NOT NULL,
  exported_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  project_count INTEGER NOT NULL DEFAULT 0,
  total_contract_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  total_settlement_amount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  total_deduction DECIMAL(14, 2) NOT NULL DEFAULT 0,
  total_final_amount DECIMAL(14, 2) NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX idx_recon_period ON reconciliation_logs(period_type, period_value);

CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_deadline ON projects(deadline);
CREATE INDEX idx_progress_project_created ON progress_reports(project_id, created_at);
CREATE INDEX idx_acceptance_project_status ON acceptance_requests(project_id, status);
CREATE INDEX idx_settlement_project_status ON settlement_requests(project_id, status);
CREATE INDEX idx_events_project_created ON project_events(project_id, created_at);

INSERT INTO users (id, name, role, title) VALUES
  ('u-owner', '林业主', 'owner', '建设单位项目经理'),
  ('u-contractor', '周承包', 'contractor', '施工单位负责人'),
  ('u-supervisor', '许监理', 'supervisor', '监理工程师'),
  ('u-finance', '陈财务', 'finance', '结算专员');

INSERT INTO projects (
  id, code, name, owner, contractor, supervisor, contract_amount, paid_amount,
  settlement_amount, progress, stage, status, status_text, risk_level, deadline
) VALUES
  ('p-river', 'GC-2026-017', '河岸步道改造工程', '东城建设办', '启明市政', '正衡监理',
   1280000.00, 384000.00, 0.00, 62, '基础与铺装', 'in_progress', '施工中', '中', '2026-07-22'),
  ('p-school', 'GC-2026-021', '实验小学教学楼修缮', '城南教育局', '荣筑工程', '信合监理',
   760000.00, 228000.00, 0.00, 100, '竣工资料', 'acceptance_requested', '待验收', '低', '2026-06-29');

INSERT INTO progress_reports (id, project_id, progress, stage, summary, blockers, reporter) VALUES
  ('r-seed-1', 'p-river', 62, '基础与铺装', '主路基层完成，亲水平台钢构安装完成 70%。', '夜间噪声审批未批复，西侧铺装班组暂缓进场。', '周承包'),
  ('r-seed-2', 'p-school', 100, '竣工资料', '屋面防水、墙面修补和电路整理均已完成。', '等待建设单位组织联合验收。', '周承包');

INSERT INTO acceptance_requests (
  id, project_id, scope, evidence, status, status_text, requested_by, reviewed_by, comment
) VALUES
  ('a-seed-1', 'p-school', '教学楼二至四层修缮工程', '竣工图、材料合格证、现场照片已提交。', 'pending', '待验收', '周承包', NULL, NULL);

INSERT INTO project_events (id, project_id, type, actor, message) VALUES
  ('e-seed-1', 'p-river', '立项', '系统', '项目已进入施工进度跟踪。'),
  ('e-seed-2', 'p-school', '验收申请', '周承包', '提交教学楼二至四层修缮工程验收。');

const panel = document.querySelector(".panel-header");

if (panel && document.getElementById("records-table")) {
  const controls = document.createElement("div");
  controls.className = "panel-navigation";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn";
  button.textContent = "核对并下载报告";

  const status = document.createElement("span");
  status.setAttribute("role", "status");
  controls.append(button, status);
  panel.append(controls);

  panel.addEventListener("change", () => { status.textContent = ""; });
  document.getElementById("reset-filters").addEventListener("click", () => { status.textContent = ""; });
  button.addEventListener("click", () => {
    try {
      if (!document.getElementById("date-error").hidden) throw new Error("请先修正日期范围。");
      const report = reconcile();
      const filename = report.rows.length ? downloadReport(report.rows) : "";
      status.textContent = filename
        ? `核对通过 · ${report.count} 条记录 · ${report.views} 次浏览 · 已发起下载 ${filename}`
        : "当前筛选没有记录。";
    } catch (error) {
      status.textContent = `核对失败 · ${error.message}`;
    }
  });
}

function readPage() {
  const label = document.getElementById("page-label").textContent;
  const page = /^第 (\d+) \/ (\d+) 页$/.exec(label);
  if (!page) throw new Error("无法读取当前页码。");
  return [Number(page[1]), Number(page[2])];
}

function readViews(value) {
  if (!/^\d+$/.test(value ?? "")) throw new Error("浏览次数缺失或格式有误。");
  return BigInt(value);
}

function reconcile() {
  const previous = document.getElementById("previous-page");
  const next = document.getElementById("next-page");
  document.getElementById("records-tab").click();
  const [start, last] = readPage();

  // 先回到第 1 页，页数作为循环上限。
  for (let i = 1; i < start; i += 1) previous.click();
  const ids = new Set();
  const totals = new Map();
  let views = 0n;
  for (let page = 1; page <= last; page += 1) {
    if (readPage()[0] !== page) throw new Error("翻页后未到达预期页码。");
    for (const row of document.querySelectorAll("#record-rows tr[data-record-id]")) {
      const { recordId, courseId } = row.dataset;
      if (!recordId || !courseId) throw new Error("缺少记录或课程编号。");
      if (ids.has(recordId)) throw new Error(`重复记录 ${recordId}。`);
      ids.add(recordId);
      const count = readViews(row.querySelector("[data-views]")?.dataset.views);
      const group = totals.get(courseId) ?? { count: 0, views: 0n };
      group.count += 1;
      group.views += count;
      totals.set(courseId, group);
      views += count;
    }
    if (page < last) next.click();
  }

  const displayedCount = document.getElementById("record-count").textContent.replaceAll(",", "");
  const displayedViews = document.getElementById("view-count").textContent.replaceAll(",", "");
  if (String(ids.size) !== displayedCount || views !== readViews(displayedViews)) {
    throw new Error("明细合计与页面总计不一致。");
  }

  document.getElementById("courses-tab").click();
  const rows = [];
  for (const row of document.querySelectorAll("#course-rows tr[data-course-id]")) {
    const { courseId, recordCount, views: courseViews } = row.dataset;
    const group = totals.get(courseId);
    const course = row.querySelector("th").textContent;
    if (!group || String(group.count) !== recordCount || group.views !== readViews(courseViews)) {
      throw new Error(`${course}的明细与课程统计不一致。`);
    }
    rows.push([courseId, course, group.count, recordCount, group.views, courseViews]);
    totals.delete(courseId);
  }
  if (totals.size) throw new Error("课程统计缺少对应行。");
  return { rows, count: ids.size, views };
}

function downloadReport(rows) {
  const header = ["课程编号", "课程", "明细记录数", "统计记录数", "明细浏览次数", "统计浏览次数"];
  const csv = [header, ...rows]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
  const start = document.getElementById("filter-start").value || "不限";
  const end = document.getElementById("filter-end").value || "不限";
  const filename = `学习核对-${start}_${end}-${Date.now()}.csv`;
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return filename;
}

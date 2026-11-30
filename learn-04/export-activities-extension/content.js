const catalog = document.querySelector("#catalog");

if (catalog) {
  const controls = document.createElement("div");
  controls.className = "actions";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "button secondary";
  button.textContent = "导出本页 CSV";

  const status = document.createElement("span");
  status.setAttribute("role", "status");

  controls.append(button, status);
  catalog.before(controls);

  // 翻页或重新筛选后，旧的下载提示与当前列表已无关。
  const clearStatus = new MutationObserver(() => { status.textContent = ""; });
  clearStatus.observe(catalog, { childList: true });

  button.addEventListener("click", () => {
    const rows = [...catalog.children].map(item => [
      item.querySelector("h2").textContent.trim(),
      item.querySelector(".format").textContent.trim(),
      item.querySelector(".status").textContent.trim(),
      item.querySelector("a").href
    ]);

    if (!rows.length) {
      status.textContent = "当前页 0 条，无文件可导出。";
      return;
    }

    const columns = ["活动名称", "活动形式", "报名状态", "详情链接"];
    const csv = [columns, ...rows]
      .map(row => row.map(value => `"${value.replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
    // UTF-8 BOM 方便用 Excel 打开时识别中文。
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const filename = `青禾活动-${Date.now()}.csv`;
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    status.textContent = `已发起下载 · ${rows.length} 条 · ${filename}`;
  });
}

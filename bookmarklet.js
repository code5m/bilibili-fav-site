/**
 * 视架 - B站收藏夹一键导入 Bookmarklet
 * 这个文件是书签工具实际加载的脚本
 * 用户点击书签后，会动态加载这个脚本到B站页面
 */

(function() {
  'use strict';

  // 视架网站地址（根据实际部署地址修改）
  const SHIJIA_URL = window.SHIJIA_BASE_URL || (location.protocol + '//' + location.host);
  
  // 如果已经加载过了，不要重复执行
  if (window.__SHIJIA_BOOKMARKLET_LOADED__) {
    console.log('[视架] 书签工具已在运行中');
    return;
  }
  window.__SHIJIA_BOOKMARKLET_LOADED__ = true;

  // API 配置
  const API_BASE = 'https://api.bilibili.com';
  const FAV_LIST_API = '/x/v3/fav/folder/created/list-all?up_mid=';
  const FAV_RESOURCE_API = '/x/v3/fav/resource/list';
  const PAGE_SIZE = 20;
  const REQUEST_DELAY = 300;

  // 创建 UI
  function createUI() {
    const overlay = document.createElement('div');
    overlay.id = 'shijia-overlay';
    overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0,0,0,0.6);
      z-index: 999999;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: white;
      border-radius: 16px;
      padding: 32px;
      max-width: 420px;
      width: 90%;
      text-align: center;
      box-shadow: 0 20px 60px rgba(0,0,0,0.3);
    `;

    modal.innerHTML = `
      <div style="font-size: 48px; margin-bottom: 16px;">📚</div>
      <h2 style="margin: 0 0 8px; font-size: 20px; color: #1a1a2e;">视架 · 导入收藏夹</h2>
      <p id="shijia-status" style="margin: 0 0 20px; color: #6b7280; font-size: 14px; line-height: 1.6;">准备中...</p>
      <div id="shijia-progress-wrap" style="display: none; margin-bottom: 20px;">
        <div style="background: #e5e7eb; border-radius: 8px; height: 8px; overflow: hidden;">
          <div id="shijia-progress-bar" style="background: #4A7CFF; height: 100%; width: 0%; border-radius: 8px; transition: width 0.3s;"></div>
        </div>
        <p id="shijia-progress-text" style="margin: 8px 0 0; font-size: 12px; color: #9ca3af;">0 / 0</p>
      </div>
      <div id="shijia-shelf-list" style="display: none; text-align: left; max-height: 200px; overflow-y: auto; margin-bottom: 16px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 8px;">
      </div>
      <button id="shijia-close-btn" style="display: none; padding: 10px 24px; border: none; border-radius: 8px; background: #4A7CFF; color: white; font-size: 14px; cursor: pointer;">关闭</button>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    document.getElementById('shijia-close-btn').onclick = () => {
      overlay.remove();
      window.__SHIJIA_BOOKMARKLET_LOADED__ = false;
    };

    return {
      status: document.getElementById('shijia-status'),
      progressWrap: document.getElementById('shijia-progress-wrap'),
      progressBar: document.getElementById('shijia-progress-bar'),
      progressText: document.getElementById('shijia-progress-text'),
      shelfList: document.getElementById('shijia-shelf-list'),
      closeBtn: document.getElementById('shijia-close-btn'),
      overlay: overlay,
    };
  }

  const ui = createUI();

  function setStatus(text) {
    ui.status.innerHTML = text;
  }

  function setProgress(current, total, detail = '') {
    ui.progressWrap.style.display = 'block';
    const percent = total > 0 ? (current / total * 100) : 0;
    ui.progressBar.style.width = percent + '%';
    ui.progressText.textContent = detail || `${current} / ${total}`;
  }

  function addShelfItem(name, count, status) {
    ui.shelfList.style.display = 'block';
    const item = document.createElement('div');
    item.style.cssText = `
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 8px;
      font-size: 13px;
      border-radius: 4px;
    `;
    item.innerHTML = `
      <span style="color: #374151; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 280px;">${name}</span>
      <span style="color: #6b7280; flex-shrink: 0; margin-left: 8px;">${count} 个 · ${status}</span>
    `;
    ui.shelfList.appendChild(item);
    ui.shelfList.scrollTop = ui.shelfList.scrollHeight;
  }

  // 获取用户UID
  function getUserId() {
    // 从URL获取
    const urlMatch = location.pathname.match(/\/(\d+)\//);
    if (urlMatch) return urlMatch[1];

    // 从Cookie获取
    const cookies = document.cookie.split(';');
    for (let c of cookies) {
      c = c.trim();
      if (c.startsWith('DedeUserID=')) {
        return c.split('=')[1];
      }
    }

    // 从页面元数据获取
    const meta = document.querySelector('meta[name="author"]');
    if (meta && meta.content) {
      const midMatch = meta.content.match(/mid:\s*(\d+)/);
      if (midMatch) return midMatch[1];
    }

    return null;
  }

  // 带延迟的 fetch
  function fetchWithDelay(url, delay = REQUEST_DELAY) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        fetch(url, { credentials: 'include' })
          .then(r => r.json())
          .then(resolve)
          .catch(reject);
      }, delay);
    });
  }

  // 格式化时长
  function formatDuration(sec) {
    if (!sec) return '0:00';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }

  // 主函数
  async function main() {
    try {
      const userId = getUserId();
      if (!userId) {
        setStatus('❌ 无法获取用户ID<br>请确保在B站页面且已登录');
        ui.closeBtn.style.display = 'inline-block';
        return;
      }

      setStatus('正在获取收藏夹列表...');

      // 获取收藏夹列表
      const favListData = await fetchWithDelay(`${API_BASE}${FAV_LIST_API}${userId}`, 200);
      if (favListData.code !== 0 || !favListData.data || !favListData.data.list) {
        setStatus('❌ 获取收藏夹列表失败<br>' + (favListData.message || '未知错误'));
        ui.closeBtn.style.display = 'inline-block';
        return;
      }

      const favList = favListData.data.list;
      if (favList.length === 0) {
        setStatus('❌ 没有找到收藏夹');
        ui.closeBtn.style.display = 'inline-block';
        return;
      }

      setStatus(`找到 ${favList.length} 个收藏夹，开始提取视频...`);

      // 配置
      const colors = ['#4A7CFF', '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3',
                      '#DDA0DD', '#F4A261', '#A8E6CF', '#FFAAA5', '#7D7C7C'];
      const emojis = ['📚', '🎬', '📖', '🎓', '💻', '🎵', '🌍', '🧠', '🏥', '✨', '💪', '💼', '🎮'];

      const shelves = [];
      const videos = [];
      let totalVideos = 0;
      let totalExpected = 0;
      const baseTime = Date.now();

      // 计算总数
      favList.forEach(f => totalExpected += f.media_count || 0);

      // 逐个提取收藏夹
      for (let i = 0; i < favList.length; i++) {
        const fav = favList[i];
        const shelfId = 's' + (i + 1);

        const shelf = {
          id: shelfId,
          name: fav.title,
          emoji: emojis[i % emojis.length],
          color: colors[i % colors.length],
          createdAt: baseTime - i * 86400000,
          bili_id: fav.id,
          bili_media_count: fav.media_count,
        };
        shelves.push(shelf);

        setStatus(`正在提取 (${i + 1}/${favList.length})<br><strong>${fav.title}</strong>`);

        // 获取视频
        const shelfVideos = [];
        const totalPages = Math.ceil((fav.media_count || 0) / PAGE_SIZE);

        for (let pn = 1; pn <= totalPages; pn++) {
          try {
            const url = `${API_BASE}${FAV_RESOURCE_API}?media_id=${fav.id}&pn=${pn}&ps=${PAGE_SIZE}&keyword=&order=mtime&type=0&tid=0&platform=web`;
            const data = await fetchWithDelay(url);

            if (data.code === 0 && data.data && data.data.medias) {
              shelfVideos.push(...data.data.medias);
              totalVideos = videos.length + shelfVideos.length;
              
              // 更新进度
              const overallProgress = ((i + (pn / totalPages)) / favList.length) * 100;
              ui.progressWrap.style.display = 'block';
              ui.progressBar.style.width = overallProgress + '%';
              ui.progressText.textContent = `${fav.title} · 第 ${pn}/${totalPages} 页 · 共 ${shelfVideos.length} 个`;
            }
          } catch (e) {
            console.warn(`获取 ${fav.title} 第${pn}页失败`, e);
          }
        }

        // 转换视频格式
        shelfVideos.forEach(v => {
          videos.push({
            id: 'v_' + v.id,
            bvid: v.bvid,
            title: v.title || '',
            cover: v.cover || '',
            up: v.upper ? v.upper.name : '',
            duration: formatDuration(v.duration),
            url: `https://www.bilibili.com/video/${v.bvid}`,
            shelfId: shelfId,
            tags: [],
            status: 'unwatched',
            notes: '',
            addedAt: (v.fav_time || Date.now() / 1000) * 1000,
            play: v.cnt_info ? v.cnt_info.play || 0 : 0,
            danmaku: v.cnt_info ? v.cnt_info.danmaku || 0 : 0,
            collect: v.cnt_info ? v.cnt_info.collect || 0 : 0,
            fav_time: v.fav_time || 0,
            pubtime: v.pubtime || 0,
            intro: v.intro || '',
          });
        });

        addShelfItem(fav.title, shelfVideos.length, '✓');
      }

      // 准备导出数据
      const exportData = {
        version: 'v2',
        source: 'bilibili-bookmarklet',
        exportTime: new Date().toISOString(),
        userMid: userId,
        shelves: shelves,
        videos: videos,
      };

      setStatus(`✅ 提取完成！<br>${shelves.length} 个收藏夹 · ${videos.length} 个视频`);

      // 显示操作按钮
      const btnContainer = document.createElement('div');
      btnContainer.style.cssText = `
        display: flex;
        gap: 10px;
        justify-content: center;
        margin-top: 16px;
        flex-wrap: wrap;
      `;
      
      const importBtn = document.createElement('button');
      importBtn.textContent = '📥 导入到视架';
      importBtn.style.cssText = `
        padding: 10px 20px;
        border: none;
        border-radius: 8px;
        background: #4A7CFF;
        color: white;
        font-size: 14px;
        cursor: pointer;
        font-weight: 500;
      `;
      importBtn.onclick = () => doImport(exportData);
      
      const quickBtn = document.createElement('button');
      quickBtn.textContent = '⚡ 快速同步';
      quickBtn.style.cssText = `
        padding: 10px 20px;
        border: none;
        border-radius: 8px;
        background: linear-gradient(135deg, #4A7CFF, #4ECDC4);
        color: white;
        font-size: 14px;
        cursor: pointer;
        font-weight: 500;
      `;
      quickBtn.onclick = () => doQuickSync(exportData);
      
      const compareBtn = document.createElement('button');
      compareBtn.textContent = '🔍 仅对比';
      compareBtn.style.cssText = `
        padding: 10px 20px;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        background: white;
        color: #374151;
        font-size: 14px;
        cursor: pointer;
        font-weight: 500;
      `;
      compareBtn.onclick = () => doCompare(exportData);
      
      const copyBtn = document.createElement('button');
      copyBtn.textContent = '📋 复制数据';
      copyBtn.style.cssText = `
        padding: 10px 20px;
        border: 1px solid #e5e7eb;
        border-radius: 8px;
        background: white;
        color: #374151;
        font-size: 14px;
        cursor: pointer;
        font-weight: 500;
      `;
      copyBtn.onclick = () => {
        navigator.clipboard.writeText(JSON.stringify(exportData)).then(() => {
          copyBtn.textContent = '✅ 已复制';
          setTimeout(() => { copyBtn.textContent = '📋 复制数据'; }, 2000);
        });
      };
      
      btnContainer.appendChild(importBtn);
      btnContainer.appendChild(quickBtn);
      btnContainer.appendChild(compareBtn);
      btnContainer.appendChild(copyBtn);
      
      const statusEl = document.getElementById('shijia-status');
      if (statusEl && statusEl.parentNode) {
        statusEl.parentNode.insertBefore(btnContainer, statusEl.nextSibling);
      }

    } catch (e) {
      console.error(e);
      setStatus(`❌ 出错了<br>${e.message}<br><br>请刷新页面重试`);
      ui.closeBtn.style.display = 'inline-block';
    }
  }

  function doImport(exportData) {
    // 保存到 localStorage
    try {
      localStorage.setItem('shijia_import_data', JSON.stringify(exportData));
    } catch (e) {
      try {
        sessionStorage.setItem('shijia_import_data', JSON.stringify(exportData));
      } catch (e2) {
        setStatus('❌ 数据量太大，无法通过浏览器存储传递<br>请使用导出脚本方式');
        return;
      }
    }

    // 跳转到视架
    window.open(`${SHIJIA_URL}?import=1`, '_blank');
    setStatus(`✅ 已打开视架<br>在新窗口中确认导入即可<br><br>你可以关闭此窗口了`);
  }

  function doCompare(exportData) {
    // 保存到 localStorage（对比专用）
    try {
      localStorage.setItem('shijia_sync_data', JSON.stringify(exportData));
    } catch (e) {
      try {
        sessionStorage.setItem('shijia_sync_data', JSON.stringify(exportData));
      } catch (e2) {
        setStatus('❌ 数据量太大，无法通过浏览器存储传递');
        return;
      }
    }

    // 跳转到视架
    window.open(`${SHIJIA_URL}?sync=1`, '_blank');
    setStatus(`✅ 已打开视架<br>在新窗口中查看对比结果<br><br>你可以关闭此窗口了`);
  }

  // 快速同步：直接打开视架并自动执行增量同步
  function doQuickSync(exportData) {
    // 保存到 localStorage
    try {
      localStorage.setItem('shijia_import_data', JSON.stringify(exportData));
    } catch (e) {
      try {
        sessionStorage.setItem('shijia_import_data', JSON.stringify(exportData));
      } catch (e2) {
        setStatus('❌ 数据量太大，无法通过浏览器存储传递');
        return;
      }
    }

    // 跳转到视架，带上快速同步参数
    window.open(`${SHIJIA_URL}?quicksync=1`, '_blank');
    setStatus(`✅ 已打开视架<br>正在快速同步，只导入新增视频<br><br>你的标签、笔记、观看状态都会保留<br><br>你可以关闭此窗口了`);
  }

  main();

})();

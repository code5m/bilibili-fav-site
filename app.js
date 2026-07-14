// ===== 数据层 =====
const STORAGE_KEY = 'shijia_data';
const THEME_KEY = 'shijia_theme';
const DATA_VERSION = 'v2'; // 数据版本号，更新数据时递增

let state = {
  shelves: [],
  videos: [],
  currentShelfId: null,
  currentVideoId: null,
  currentFilter: 'all',
  selectedEmoji: '📚',
  selectedColor: '#4A7CFF',
  editingShelfId: null,
  shelfSort: 'recent', // 书架排序方式
  _dataLoaded: false,  // 数据是否已加载完成
};

// 示例数据 - 已导入B站真实收藏
const sampleData = {
  shelves: [],
  videos: []
};

// ===== 初始化 =====
function init() {
  loadTheme();
  // 异步加载数据，加载完成后渲染
  loadData().then(() => {
    state._dataLoaded = true;
    renderBookshelves();
    populateShelfSelect();
    renderTagsCloud();
  });
}

// 加载数据：IndexedDB → localStorage → 初始数据
function loadData() {
  return new Promise((resolve) => {
    // 1. 先尝试从 IndexedDB 加载
    if (window.SJDB) {
      SJDB.getAllData().then((data) => {
        if (data.shelves && data.shelves.length > 0) {
          state.shelves = data.shelves;
          state.videos = data.videos;
          console.log(`[IndexedDB] 已加载: ${state.shelves.length} 个书架, ${state.videos.length} 个视频`);
          resolve();
          return;
        }

        // 2. IndexedDB 没数据，尝试从 localStorage 迁移
        tryMigrateFromLocalStorage().then((migrateResult) => {
          if (migrateResult && migrateResult.migrated) {
            console.log(`[迁移] 从 localStorage 迁移成功: ${migrateResult.shelves} 个书架, ${migrateResult.videos} 个视频`);
            // 迁移后重新从 IndexedDB 加载
            return SJDB.getAllData();
          }
          return null;
        }).then((migratedData) => {
          if (migratedData && migratedData.shelves && migratedData.shelves.length > 0) {
            state.shelves = migratedData.shelves;
            state.videos = migratedData.videos;
            resolve();
            return;
          }

          // 3. 都没有数据，使用初始数据（data.js）
          if (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.shelves && window.__INITIAL_DATA__.shelves.length > 0) {
            const initData = window.__INITIAL_DATA__;
            state.shelves = initData.shelves || [];
            state.videos = initData.videos || [];
            saveData().then(() => {
              console.log(`[初始数据] 已加载: ${state.shelves.length} 个书架, ${state.videos.length} 个视频`);
              resolve();
            });
            return;
          }

          // 4. 最后兜底：使用 sampleData
          initSampleData();
          resolve();
        });
      }).catch((err) => {
        console.warn('[IndexedDB] 加载失败，降级到 localStorage', err);
        loadFromLocalStorageFallback();
        resolve();
      });
    } else {
      // SJDB 不可用，直接用 localStorage
      loadFromLocalStorageFallback();
      resolve();
    }
  });
}

// 从 localStorage 加载（降级方案）
function loadFromLocalStorageFallback() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (data.version === DATA_VERSION) {
        state.shelves = data.shelves || [];
        state.videos = data.videos || [];
        return;
      }
    } catch (e) {
      console.error('加载数据失败', e);
    }
  }
  // 都没有就用初始数据
  if (window.__INITIAL_DATA__ && window.__INITIAL_DATA__.shelves && window.__INITIAL_DATA__.shelves.length > 0) {
    state.shelves = window.__INITIAL_DATA__.shelves || [];
    state.videos = window.__INITIAL_DATA__.videos || [];
  } else {
    state.shelves = [...sampleData.shelves];
    state.videos = [...sampleData.videos];
  }
  // 保存到 localStorage
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    version: DATA_VERSION,
    shelves: state.shelves,
    videos: state.videos,
  }));
}

// 尝试从 localStorage 迁移到 IndexedDB
function tryMigrateFromLocalStorage() {
  if (!window.SJDB) return Promise.resolve({ migrated: false });
  return SJDB.migrateFromLocalStorage(STORAGE_KEY);
}

function initSampleData() {
  state.shelves = [...sampleData.shelves];
  state.videos = [...sampleData.videos];
  saveData();
}

// 保存数据：同时保存到 IndexedDB 和 localStorage
function saveData() {
  const data = {
    version: DATA_VERSION,
    shelves: state.shelves,
    videos: state.videos,
  };

  // 保存到 localStorage（降级备份）
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('localStorage 保存失败（可能超过容量限制）', e);
  }

  // 保存到 IndexedDB
  if (window.SJDB) {
    return SJDB.saveAllData(data).catch((err) => {
      console.warn('IndexedDB 保存失败', err);
    });
  }

  return Promise.resolve();
}

function loadTheme() {
  const theme = localStorage.getItem(THEME_KEY) || 'light';
  if (theme === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
}

// ===== 导航 =====
function goHome() {
  showPage('home');
  renderBookshelves();
  document.getElementById('searchInput').value = '';
}

function showPage(pageName) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + pageName).classList.add('active');
  window.scrollTo(0, 0);
}

function openShelf(shelfId) {
  state.currentShelfId = shelfId;
  state.currentFilter = 'all';
  showPage('shelf');
  renderShelfPage();
}

// ===== 渲染：书架首页 =====
function renderBookshelves() {
  // 渲染统计卡片
  renderStats();
  // 渲染同步状态
  renderSyncStatus();

  const container = document.getElementById('bookshelves');

  if (state.shelves.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📚</div>
        <p class="empty-text">还没有书架，创建你的第一个书架吧</p>
      </div>
    `;
    return;
  }

  // 根据排序方式排序书架
  let sortedShelves = [...state.shelves];
  switch (state.shelfSort) {
    case 'count':
      sortedShelves.sort((a, b) => {
        const countA = state.videos.filter(v => v.shelfId === a.id).length;
        const countB = state.videos.filter(v => v.shelfId === b.id).length;
        return countB - countA;
      });
      break;
    case 'name':
      sortedShelves.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
      break;
    case 'recent':
    default:
      // 按书架中最新添加的视频时间排序
      sortedShelves.sort((a, b) => {
        const videosA = state.videos.filter(v => v.shelfId === a.id);
        const videosB = state.videos.filter(v => v.shelfId === b.id);
        const latestA = videosA.length > 0 ? Math.max(...videosA.map(v => v.addedAt)) : 0;
        const latestB = videosB.length > 0 ? Math.max(...videosB.map(v => v.addedAt)) : 0;
        return latestB - latestA;
      });
      break;
  }

  // 更新排序按钮状态
  document.querySelectorAll('.sort-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.sort === state.shelfSort);
  });

  container.innerHTML = sortedShelves.map(shelf => {
    const shelfVideos = state.videos.filter(v => v.shelfId === shelf.id);
    const unwatched = shelfVideos.filter(v => v.status === 'unwatched').length;
    const previews = shelfVideos.slice(0, 5);
    const previewHtml = previews.map(v => `
      <div class="shelf-preview-item">
        <img src="${v.cover}" alt="${v.title}" loading="lazy">
      </div>
    `).join('');

    const moreCount = shelfVideos.length - 5;
    const moreHtml = moreCount > 0 ? `<div class="shelf-preview-more">+${moreCount}</div>` : '';

    return `
      <div class="shelf-card" style="--shelf-color: ${shelf.color}" onclick="openShelf('${shelf.id}')">
        <div class="shelf-card-header">
          <div>
            <div class="shelf-card-icon">${shelf.emoji}</div>
            <div class="shelf-card-name">${shelf.name}</div>
            <div class="shelf-card-count">${shelfVideos.length} 个视频</div>
          </div>
          <button class="shelf-card-menu" onclick="event.stopPropagation(); openShelfSettings('${shelf.id}')">⋯</button>
        </div>
        <div class="shelf-preview">
          ${previewHtml}
          ${moreHtml}
        </div>
        <div class="shelf-card-footer">
          <span>最近更新</span>
          ${unwatched > 0 ? `<span class="unwatched-badge">${unwatched} 个未看</span>` : '<span>已看完</span>'}
        </div>
      </div>
    `;
  }).join('');

  // 渲染继续观看
  renderContinueWatching();
}

function renderStats() {
  const totalVideos = state.videos.length;
  const totalShelves = state.shelves.length;
  const unwatched = state.videos.filter(v => v.status === 'unwatched').length;
  const watching = state.videos.filter(v => v.status === 'watching').length;

  const statsRow = document.getElementById('statsRow');
  statsRow.innerHTML = `
    <div class="stat-card">
      <div class="stat-card-icon">📚</div>
      <div class="stat-card-value">${totalShelves}</div>
      <div class="stat-card-label">书架总数</div>
    </div>
    <div class="stat-card">
      <div class="stat-card-icon">🎬</div>
      <div class="stat-card-value">${totalVideos}</div>
      <div class="stat-card-label">视频总数</div>
    </div>
    <div class="stat-card">
      <div class="stat-card-icon">👀</div>
      <div class="stat-card-value">${unwatched}</div>
      <div class="stat-card-label">待观看</div>
    </div>
    <div class="stat-card">
      <div class="stat-card-icon">⏳</div>
      <div class="stat-card-value">${watching}</div>
      <div class="stat-card-label">在看</div>
    </div>
  `;
}

// ===== 同步状态管理 =====
const SYNC_STATUS_KEY = 'shijia_sync_status';

// 获取同步状态
function getSyncStatus() {
  try {
    const saved = localStorage.getItem(SYNC_STATUS_KEY);
    if (saved) return JSON.parse(saved);
  } catch (e) {}
  return {
    lastSyncTime: null,
    lastSyncCount: 0,
    totalBiliVideos: 0,
    syncHistory: [],
  };
}

// 保存同步状态
function saveSyncStatus(status) {
  try {
    localStorage.setItem(SYNC_STATUS_KEY, JSON.stringify(status));
  } catch (e) {}
}

// 记录一次同步
function recordSync(newCount, totalCount) {
  const status = getSyncStatus();
  status.lastSyncTime = Date.now();
  status.lastSyncCount = newCount;
  status.totalBiliVideos = totalCount;
  status.syncHistory.unshift({
    time: Date.now(),
    newCount: newCount,
    totalCount: totalCount,
  });
  // 只保留最近10条
  if (status.syncHistory.length > 10) {
    status.syncHistory = status.syncHistory.slice(0, 10);
  }
  saveSyncStatus(status);
  renderSyncStatus();
}

// 格式化时间
function formatTimeAgo(timestamp) {
  if (!timestamp) return '还没有同步过';
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  
  if (minutes < 1) return '刚刚同步过';
  if (minutes < 60) return `${minutes} 分钟前同步过`;
  if (hours < 24) return `${hours} 小时前同步过`;
  if (days < 30) return `${days} 天前同步过`;
  
  const date = new Date(timestamp);
  return `${date.getMonth() + 1}月${date.getDate()}日同步过`;
}

// 渲染同步状态
function renderSyncStatus() {
  const status = getSyncStatus();
  const desc = document.getElementById('syncStatusDesc');
  if (!desc) return;
  
  if (status.lastSyncTime) {
    desc.textContent = `${formatTimeAgo(status.lastSyncTime)} · 上次新增 ${status.lastSyncCount} 个`;
  } else {
    desc.textContent = '还没有同步过数据，点右边快速同步吧';
  }
}

// 快速同步：检测Bookmarklet数据，直接导入新增
function quickSync() {
  // 先检查是否有待同步的数据
  const importData = localStorage.getItem('shijia_import_data') || sessionStorage.getItem('shijia_import_data');
  const syncData = localStorage.getItem('shijia_sync_data') || sessionStorage.getItem('shijia_sync_data');
  
  if (importData || syncData) {
    // 有待同步的数据，直接导入
    const rawData = JSON.parse(importData || syncData);
    try {
      const data = normalizeBiliData(rawData);
      const newCount = doQuickImport(data);
      if (newCount > 0) {
        recordSync(newCount, data.videos.length);
        showToast(`⚡ 快速同步完成！新增 ${newCount} 个视频\n\n你的标签、笔记、观看状态都已保留`);
      } else {
        showToast('✅ 已经是最新的了，没有新视频');
      }
      localStorage.removeItem('shijia_import_data');
      localStorage.removeItem('shijia_sync_data');
      sessionStorage.removeItem('shijia_import_data');
      sessionStorage.removeItem('shijia_sync_data');
    } catch (e) {
      showToast('同步失败：' + e.message);
    }
  } else {
    // 没有数据，提示用户去B站用Bookmarklet
    if (confirm('⚡ 快速同步\n\n需要先在B站页面点击书签工具获取数据，然后回到这里自动同步。\n\n是否打开B站收藏夹页面？')) {
      window.open('https://space.bilibili.com/', '_blank');
    }
  }
}

// 执行快速导入（只导入新增的，保留用户数据）
function doQuickImport(data) {
  // 先自动备份
  autoBackup('快速同步前');
  
  let newCount = 0;
  let newShelfCount = 0;
  
  data.shelves.forEach(shelf => {
    // 检查书架是否已存在（按bili_id匹配）
    let existingShelf = state.shelves.find(s => s.bili_id === shelf.bili_id);
    if (!existingShelf) {
      // 按名称兜底匹配
      existingShelf = state.shelves.find(s => 
        s.name.trim().toLowerCase() === shelf.name.trim().toLowerCase()
      );
    }
    
    if (!existingShelf) {
      // 新建书架
      const newShelf = {
        id: 's_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        name: shelf.name,
        emoji: shelf.emoji || '📚',
        color: shelf.color || '#4A7CFF',
        createdAt: Date.now(),
        bili_id: shelf.bili_id,
      };
      state.shelves.push(newShelf);
      existingShelf = newShelf;
      newShelfCount++;
    }
    
    // 处理该书架的视频
    const shelfVideos = data.videos.filter(v => v.shelfId === shelf.id);
    const existingVideosInShelf = state.videos.filter(v => v.shelfId === existingShelf.id);
    const existingBVids = new Set(existingVideosInShelf.map(v => v.bvid).filter(Boolean));
    const existingAids = new Set(existingVideosInShelf.map(v => 'aid:' + v.aid).filter(Boolean));
    
    shelfVideos.forEach(v => {
      const vkey = v.bvid || ('aid:' + v.aid);
      const exists = v.bvid ? existingBVids.has(v.bvid) : existingAids.has('aid:' + v.aid);
      
      if (!exists) {
        // 新视频：添加
        const newVideo = {
          ...v,
          id: 'v_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          shelfId: existingShelf.id,
          status: 'unwatched',
          notes: '',
          tags: [],
          addedAt: Date.now(),
        };
        state.videos.push(newVideo);
        newCount++;
      } else {
        // 已存在：更新基本信息，但保留用户数据
        const existingVideo = existingVideosInShelf.find(ev => 
          (v.bvid && ev.bvid === v.bvid) || (v.aid && ev.aid === v.aid)
        );
        if (existingVideo) {
          // 更新可能变化的字段
          if (v.title) existingVideo.title = v.title;
          if (v.cover) existingVideo.cover = v.cover;
          if (v.up) existingVideo.up = v.up;
          if (v.duration) existingVideo.duration = v.duration;
        }
      }
    });
  });
  
  if (newCount > 0 || newShelfCount > 0) {
    saveData();
    renderBookshelves();
    renderTagsCloud();
  }
  
  return newCount;
}

function sortShelves(sortBy) {
  state.shelfSort = sortBy;
  renderBookshelves();
}

function renderContinueWatching() {
  const watchingVideos = state.videos
    .filter(v => v.status === 'watching')
    .sort((a, b) => b.addedAt - a.addedAt)
    .slice(0, 6);

  const section = document.getElementById('continueSection');
  const row = document.getElementById('continueRow');

  if (watchingVideos.length === 0) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'block';
  row.innerHTML = watchingVideos.map(v => {
    const shelf = state.shelves.find(s => s.id === v.shelfId);
    return `
      <div class="video-card" style="min-width: 220px; flex-shrink: 0;" onclick="playVideo('${v.id}')">
        <div class="video-thumb">
          <img src="${v.cover}" alt="${v.title}" loading="lazy" onload="this.classList.add('loaded')" onerror="this.classList.add('loaded');this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 200%22><rect fill=%22%23e5e7eb%22 width=%22320%22 height=%22200%22/><text x=%22160%22 y=%22105%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%239ca3af%22>🎬</text></svg>'">
          <span class="video-duration">${v.duration}</span>
          <span class="video-status-badge watching">在看</span>
          <div class="video-play-overlay"><div class="play-icon">▶</div></div>
        </div>
        <div class="video-title">${v.title}</div>
        <div class="video-up">${v.up} · ${shelf ? shelf.name : ''}</div>
      </div>
    `;
  }).join('');
}

// ===== 渲染：书架详情 =====
function renderShelfPage() {
  const shelf = state.shelves.find(s => s.id === state.currentShelfId);
  if (!shelf) {
    goHome();
    return;
  }

  document.getElementById('shelfEmoji').textContent = shelf.emoji;
  document.getElementById('shelfTitle').textContent = shelf.name;

  const shelfVideos = state.videos.filter(v => v.shelfId === shelf.id);
  const unwatched = shelfVideos.filter(v => v.status === 'unwatched').length;
  document.getElementById('shelfMeta').textContent = `${shelfVideos.length} 个视频 · ${unwatched} 个未看`;

  // 更新筛选标签状态
  document.querySelectorAll('.filter-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.filter === state.currentFilter);
  });

  renderVideoGrid();
}

function filterVideos(filter) {
  state.currentFilter = filter;
  renderShelfPage();
}

function renderVideoGrid() {
  const grid = document.getElementById('videoGrid');
  const empty = document.getElementById('shelfEmpty');

  let videos = state.videos.filter(v => v.shelfId === state.currentShelfId);

  if (state.currentFilter !== 'all') {
    videos = videos.filter(v => v.status === state.currentFilter);
  }

  videos.sort((a, b) => b.addedAt - a.addedAt);

  if (videos.length === 0) {
    grid.style.display = 'none';
    empty.style.display = 'block';
    return;
  }

  grid.style.display = 'grid';
  empty.style.display = 'none';

  grid.innerHTML = videos.map(v => `
    <div class="video-card" onclick="playVideo('${v.id}')">
      <div class="video-thumb">
        <img src="${v.cover}" alt="${v.title}" loading="lazy" onload="this.classList.add('loaded')" onerror="this.classList.add('loaded');this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 200%22><rect fill=%22%23e5e7eb%22 width=%22320%22 height=%22200%22/><text x=%22160%22 y=%22105%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%239ca3af%22>🎬</text></svg>'">
        <span class="video-duration">${v.duration}</span>
        ${v.status !== 'unwatched' ? `<span class="video-status-badge ${v.status}">${statusText(v.status)}</span>` : ''}
        <div class="video-play-overlay"><div class="play-icon">▶</div></div>
      </div>
      <div class="video-title">${v.title}</div>
      <div class="video-up">${v.up}</div>
      ${v.tags && v.tags.length > 0 ? `
        <div class="video-tags">
          ${v.tags.slice(0, 3).map(t => `<span class="video-tag">${t}</span>`).join('')}
        </div>
      ` : ''}
    </div>
  `).join('');
}

function statusText(status) {
  const map = { watching: '在看', watched: '已看完', unwatched: '想看' };
  return map[status] || status;
}

// ===== 放映室 =====
function playVideo(videoId) {
  const video = state.videos.find(v => v.id === videoId);
  if (!video) return;

  state.currentVideoId = videoId;

  document.getElementById('theaterTitle').textContent = video.title;
  document.getElementById('theaterUp').textContent = video.up;
  document.getElementById('theaterStatus').value = video.status;
  document.getElementById('notesTextarea').value = video.notes || '';
  document.getElementById('theaterNotes').classList.remove('active');

  // 设置播放器 - 使用B站嵌入地址
  const iframe = document.getElementById('theaterIframe');
  const bvid = video.bvid || extractBvid(video.url);
  if (bvid) {
    iframe.src = `https://player.bilibili.com/player.html?bvid=${bvid}&high_quality=1&danmaku=0`;
  } else {
    iframe.src = '';
  }

  document.getElementById('theater').classList.add('active');
  document.body.style.overflow = 'hidden';

  // 自动标记为"在看"
  if (video.status === 'unwatched') {
    updateVideoStatus('watching', true);
  }
}

function closeTheater() {
  document.getElementById('theater').classList.remove('active');
  document.getElementById('theaterIframe').src = '';
  document.body.style.overflow = '';
  state.currentVideoId = null;
  // 刷新列表
  if (state.currentShelfId) {
    renderShelfPage();
  }
  renderBookshelves();
}

function updateVideoStatus(status, silent = false) {
  const video = state.videos.find(v => v.id === state.currentVideoId);
  if (!video) return;

  video.status = status;
  saveData();

  if (!silent) {
    showToast(`已标记为「${statusText(status)}」`);
  }
}

function toggleNotes() {
  const notes = document.getElementById('theaterNotes');
  notes.classList.toggle('active');
}

function saveNotes() {
  const video = state.videos.find(v => v.id === state.currentVideoId);
  if (!video) return;

  video.notes = document.getElementById('notesTextarea').value;
  saveData();
}

function setPlaybackRate(rate) {
  // 注意：跨域iframe无法直接控制播放速度
  // 这里做一个提示
  showToast(`倍速 ${rate}x（B站播放器内可调整）`);
}

// ===== 提取BV号 =====
function extractBvid(url) {
  const match = url.match(/BV[a-zA-Z0-9]+/);
  return match ? match[0] : null;
}

// ===== 添加视频 =====
function openAddModal() {
  document.getElementById('addUrl').value = '';
  document.getElementById('addTitle').value = '';
  document.getElementById('addTags').value = '';
  populateShelfSelect();
  document.getElementById('addModal').classList.add('active');
  setTimeout(() => document.getElementById('addUrl').focus(), 100);
}

function closeAddModal() {
  document.getElementById('addModal').classList.remove('active');
}

function populateShelfSelect() {
  const select = document.getElementById('addShelf');
  if (!select) return;

  select.innerHTML = state.shelves
    .map(s => `<option value="${s.id}" ${s.id === state.currentShelfId ? 'selected' : ''}>${s.emoji} ${s.name}</option>`)
    .join('');
}

function addVideo() {
  const url = document.getElementById('addUrl').value.trim();
  const title = document.getElementById('addTitle').value.trim();
  const shelfId = document.getElementById('addShelf').value;
  const tagsStr = document.getElementById('addTags').value.trim();

  if (!url) {
    showToast('请输入视频链接');
    return;
  }

  if (!shelfId) {
    showToast('请选择书架');
    return;
  }

  const bvid = extractBvid(url);
  const tags = tagsStr ? tagsStr.split(/[,，]/).map(t => t.trim()).filter(Boolean) : [];

  const video = {
    id: 'v' + Date.now(),
    title: title || '视频 ' + bvid,
    url: url,
    bvid: bvid,
    cover: `https://picsum.photos/seed/${bvid || Date.now()}/400/250`,
    up: '未知UP主',
    duration: '--:--',
    shelfId: shelfId,
    tags: tags,
    status: 'unwatched',
    notes: '',
    addedAt: Date.now(),
  };

  state.videos.unshift(video);
  saveData();
  closeAddModal();
  showToast('添加成功！');

  // 刷新当前页面
  if (state.currentShelfId === shelfId) {
    renderShelfPage();
  }
  renderBookshelves();
}

// ===== 新建书架 =====
function openNewShelfModal() {
  state.editingShelfId = null;
  state.selectedEmoji = '📚';
  state.selectedColor = '#4A7CFF';
  document.getElementById('newShelfName').value = '';

  // 重置选择状态
  document.querySelectorAll('.emoji-option').forEach((el, i) => {
    el.classList.toggle('selected', i === 0);
  });
  document.querySelectorAll('.color-option').forEach((el, i) => {
    el.classList.toggle('selected', i === 0);
  });

  document.querySelector('#newShelfModal .modal-title').textContent = '新建书架';
  document.getElementById('newShelfModal').classList.add('active');
  setTimeout(() => document.getElementById('newShelfName').focus(), 100);
}

function closeNewShelfModal() {
  document.getElementById('newShelfModal').classList.remove('active');
}

function selectEmoji(el) {
  document.querySelectorAll('.emoji-option').forEach(e => e.classList.remove('selected'));
  el.classList.add('selected');
  state.selectedEmoji = el.textContent;
}

function selectColor(el, color) {
  document.querySelectorAll('.color-option').forEach(e => e.classList.remove('selected'));
  el.classList.add('selected');
  state.selectedColor = color;
}

function createShelf() {
  const name = document.getElementById('newShelfName').value.trim();

  if (!name) {
    showToast('请输入书架名称');
    return;
  }

  if (state.editingShelfId) {
    // 编辑模式
    const shelf = state.shelves.find(s => s.id === state.editingShelfId);
    if (shelf) {
      shelf.name = name;
      shelf.emoji = state.selectedEmoji;
      shelf.color = state.selectedColor;
    }
    showToast('书架已更新');
  } else {
    // 新建模式
    const shelf = {
      id: 's' + Date.now(),
      name: name,
      emoji: state.selectedEmoji,
      color: state.selectedColor,
      createdAt: Date.now(),
    };
    state.shelves.push(shelf);
    showToast('书架创建成功！');
  }

  saveData();
  closeNewShelfModal();
  renderBookshelves();

  if (state.currentShelfId && state.editingShelfId === state.currentShelfId) {
    renderShelfPage();
  }
}

// ===== 书架菜单 =====
function openShelfSettings(shelfId) {
  state.currentShelfId = shelfId;
  openShelfMenu();
}

function openShelfMenu() {
  document.getElementById('shelfMenuModal').classList.add('active');
}

function closeShelfMenu() {
  document.getElementById('shelfMenuModal').classList.remove('active');
}

function editShelf() {
  closeShelfMenu();
  const shelf = state.shelves.find(s => s.id === state.currentShelfId);
  if (!shelf) return;

  state.editingShelfId = shelf.id;
  state.selectedEmoji = shelf.emoji;
  state.selectedColor = shelf.color;

  document.getElementById('newShelfName').value = shelf.name;
  document.querySelector('#newShelfModal .modal-title').textContent = '编辑书架';

  // 设置选中的emoji和color
  document.querySelectorAll('.emoji-option').forEach(el => {
    el.classList.toggle('selected', el.textContent === shelf.emoji);
  });
  document.querySelectorAll('.color-option').forEach(el => {
    const bg = el.style.background;
    el.classList.toggle('selected', bg === shelf.color || bg.includes(shelf.color));
  });

  document.getElementById('newShelfModal').classList.add('active');
}

function deleteShelf() {
  if (!confirm('确定要删除这个书架吗？里面的视频也会一起删除。')) {
    return;
  }

  const shelfId = state.currentShelfId;
  state.shelves = state.shelves.filter(s => s.id !== shelfId);
  state.videos = state.videos.filter(v => v.shelfId !== shelfId);
  saveData();
  closeShelfMenu();
  goHome();
  showToast('书架已删除');
}

// ===== 搜索 =====
function handleSearch(query) {
  query = query.trim();

  if (!query) {
    if (state.currentShelfId) {
      showPage('shelf');
    } else {
      showPage('home');
    }
    return;
  }

  const results = state.videos.filter(v =>
    v.title.toLowerCase().includes(query.toLowerCase()) ||
    v.up.toLowerCase().includes(query.toLowerCase()) ||
    (v.tags && v.tags.some(t => t.toLowerCase().includes(query.toLowerCase())))
  );

  document.getElementById('searchSubtitle').textContent = `找到 ${results.length} 个相关视频`;

  const grid = document.getElementById('searchGrid');
  const empty = document.getElementById('searchEmpty');

  if (results.length === 0) {
    grid.style.display = 'none';
    empty.style.display = 'block';
  } else {
    grid.style.display = 'grid';
    empty.style.display = 'none';

    grid.innerHTML = results.map(v => {
      const shelf = state.shelves.find(s => s.id === v.shelfId);
      return `
        <div class="video-card" onclick="playVideo('${v.id}')">
          <div class="video-thumb">
            <img src="${v.cover}" alt="${v.title}" loading="lazy" onload="this.classList.add('loaded')" onerror="this.classList.add('loaded');this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 200%22><rect fill=%22%23e5e7eb%22 width=%22320%22 height=%22200%22/><text x=%22160%22 y=%22105%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%239ca3af%22>🎬</text></svg>'">
            <span class="video-duration">${v.duration}</span>
            ${v.status !== 'unwatched' ? `<span class="video-status-badge ${v.status}">${statusText(v.status)}</span>` : ''}
            <div class="video-play-overlay"><div class="play-icon">▶</div></div>
          </div>
          <div class="video-title">${v.title}</div>
          <div class="video-up">${v.up}${shelf ? ' · ' + shelf.name : ''}</div>
        </div>
      `;
    }).join('');
  }

  showPage('search');
}

// ===== B站收藏夹导入 =====
let importFavData = null;
let cookieSessdata = '';
let cookieFavList = [];
let cookieFollowList = [];
let cookieUserInfo = null;

function openImportModal() {
  closeSettings();
  importFavData = null;
  document.getElementById('importUrl').value = '';
  const exportInput = document.getElementById('exportDataInput');
  if (exportInput) exportInput.value = '';
  document.getElementById('linkStep1').style.display = 'block';
  document.getElementById('linkStep2').style.display = 'none';
  document.getElementById('importTabLink').style.display = 'block';
  document.getElementById('importTabCookie').style.display = 'none';
  document.getElementById('importTabs').style.display = 'flex';
  document.getElementById('importSuccess').style.display = 'none';
  switchImportTab('link');
  document.getElementById('importModal').classList.add('active');
  setTimeout(() => document.getElementById('importUrl').focus(), 100);
}

function closeImportModal() {
  document.getElementById('importModal').classList.remove('active');
  renderBookshelves();
}

function switchImportTab(tab) {
  document.querySelectorAll('.import-tab').forEach((el, i) => {
    el.classList.toggle('active', 
      (tab === 'link' && i === 0) || 
      (tab === 'cookie' && i === 1) || 
      (tab === 'bookmarklet' && i === 2)
    );
  });
  document.getElementById('importTabLink').style.display = tab === 'link' ? 'block' : 'none';
  document.getElementById('importTabCookie').style.display = tab === 'cookie' ? 'block' : 'none';
  document.getElementById('importTabBookmarklet').style.display = tab === 'bookmarklet' ? 'block' : 'none';
  if (tab === 'cookie') {
    setTimeout(() => document.getElementById('sessData')?.focus(), 100);
  }
}

// CORS代理
function corsProxy(url) {
  return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(url);
}

// 带Cookie的请求
async function fetchWithSessdata(apiUrl) {
  const proxyUrl = corsProxy(apiUrl);
  const headers = {};
  if (cookieSessdata) {
    // 注意：跨域代理无法直接设置Cookie，需要通过代理的参数传递
    // 这里我们用代理的 cookies 参数
  }
  const response = await fetch(proxyUrl, {
    credentials: 'include',
  });
  return await response.json();
}

// 从链接中提取收藏夹ID
function extractFavId(url) {
  const fidMatch = url.match(/fid=(\d+)/);
  if (fidMatch) return fidMatch[1];
  const favlistMatch = url.match(/favlist.*?fid=(\d+)/);
  if (favlistMatch) return favlistMatch[1];
  if (/^\d+$/.test(url.trim())) return url.trim();
  const mlMatch = url.match(/ml(\d+)/);
  if (mlMatch) return mlMatch[1];
  return null;
}

// ===== 方式一：公开链接导入 =====
async function parseFavList() {
  const url = document.getElementById('importUrl').value.trim();
  if (!url) {
    showToast('请输入收藏夹链接');
    return;
  }

  const mediaId = extractFavId(url);
  if (!mediaId) {
    showToast('无法识别收藏夹ID，请检查链接格式');
    return;
  }

  showToast('正在解析收藏夹...');

  try {
    const apiUrl = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${mediaId}&pn=1&ps=20&platform=web`;
    const data = await fetchWithSessdata(apiUrl);

    if (data.code !== 0) {
      showToast(data.message || '解析失败，请确认收藏夹是公开的');
      return;
    }

    const info = data.data.info;
    const medias = data.data.medias || [];
    const hasMore = data.data.has_more;

    let allMedias = [...medias];
    let page = 2;

    if (hasMore) {
      while (page <= 10 && allMedias.length < info.media_count) {
        try {
          const nextUrl = `https://api.bilibili.com/x/v3/fav/resource/list?media_id=${mediaId}&pn=${page}&ps=20&platform=web`;
          const nextData = await fetchWithSessdata(nextUrl);
          if (nextData.code === 0 && nextData.data.medias) {
            allMedias = allMedias.concat(nextData.data.medias);
            if (!nextData.data.has_more) break;
          } else {
            break;
          }
          page++;
        } catch (e) {
          break;
        }
      }
    }

    importFavData = {
      id: info.id,
      title: info.title,
      cover: info.cover,
      mediaCount: info.media_count,
      medias: allMedias,
    };

    showLinkPreview();

  } catch (e) {
    console.error(e);
    showToast('网络请求失败，请稍后重试');
  }
}

function showLinkPreview() {
  document.getElementById('linkStep1').style.display = 'none';
  document.getElementById('linkStep2').style.display = 'block';

  document.getElementById('linkFavTitle').textContent = importFavData.title;
  document.getElementById('linkFavCount').textContent = `${importFavData.medias.length} 个视频`;

  const previewList = document.getElementById('linkPreviewList');
  previewList.innerHTML = importFavData.medias.slice(0, 5).map(m => `
    <div class="import-preview-item">
      <img class="import-preview-thumb" src="${m.cover || 'https://picsum.photos/seed/' + m.id + '/64/40'}" alt="">
      <div class="import-preview-info">
        <div class="import-preview-item-title">${m.title}</div>
        <div class="import-preview-item-up">${m.upper ? m.upper.name : '未知UP主'}</div>
      </div>
    </div>
  `).join('');

  if (importFavData.medias.length > 5) {
    previewList.innerHTML += `
      <div class="import-preview-item" style="justify-content: center; color: var(--text-tertiary); font-size: 13px;">
        ...还有 ${importFavData.medias.length - 5} 个视频
      </div>
    `;
  }

  const shelfSelect = document.getElementById('linkTargetShelf');
  shelfSelect.innerHTML = state.shelves
    .map(s => `<option value="${s.id}">${s.emoji} ${s.name}</option>`)
    .join('');
}

function toggleLinkTarget() {
  const target = document.querySelector('input[name="linkTarget"]:checked').value;
  document.getElementById('linkTargetShelf').style.display = target === 'existing' ? 'block' : 'none';
}

function doLinkImport() {
  if (!importFavData) return;

  let shelfId;
  const target = document.querySelector('input[name="linkTarget"]:checked').value;

  if (target === 'new') {
    shelfId = createShelfFromFav(importFavData.title);
  } else {
    shelfId = document.getElementById('linkTargetShelf').value;
  }

  const count = importVideosToShelf(importFavData.medias, shelfId);

  showImportSuccess(`已导入 ${count} 个视频到「${getShelfName(shelfId)}」`);
}

function createShelfFromFav(name) {
  const shelfId = 's' + Date.now();
  const colors = ['#4A7CFF', '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3', '#DDA0DD', '#F4A261'];
  const emojis = ['📚', '🎬', '📖', '🎓', '💻', '💰', '🎨', '🍳', '🎮', '🎵'];
  state.shelves.push({
    id: shelfId,
    name: name,
    emoji: emojis[Math.floor(Math.random() * emojis.length)],
    color: colors[Math.floor(Math.random() * colors.length)],
    createdAt: Date.now(),
  });
  return shelfId;
}

function getShelfName(shelfId) {
  const s = state.shelves.find(s => s.id === shelfId);
  return s ? s.name : '';
}

function importVideosToShelf(medias, shelfId) {
  let count = 0;
  medias.forEach((m, idx) => {
    const bvid = m.bvid || '';
    const exists = state.videos.some(v => v.bvid === bvid && v.shelfId === shelfId);
    if (exists) return;

    state.videos.push({
      id: 'v' + Date.now() + idx,
      title: m.title,
      url: bvid ? `https://www.bilibili.com/video/${bvid}` : m.link || '',
      bvid: bvid,
      cover: m.cover || `https://picsum.photos/seed/${m.id}/400/250`,
      up: m.upper ? m.upper.name : '未知UP主',
      duration: formatDuration(m.duration),
      shelfId: shelfId,
      tags: [],
      status: 'unwatched',
      notes: '',
      addedAt: Date.now() + idx,
    });
    count++;
  });
  saveData();
  return count;
}

function showImportSuccess(detail) {
  document.getElementById('importTabLink').style.display = 'none';
  document.getElementById('importTabCookie').style.display = 'none';
  document.getElementById('importTabs').style.display = 'none';
  document.getElementById('importSuccess').style.display = 'block';
  document.getElementById('importSuccessDetail').textContent = detail;
}

function formatDuration(seconds) {
  if (!seconds) return '--:--';
  if (typeof seconds === 'string') return seconds;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ===== 方式二：一键导出脚本 =====
// 导出脚本 - 在B站页面运行，获取所有收藏夹和视频
function getExportScript() {
  return `
(async function() {
  console.log('📚 视架 - 正在导出B站收藏夹数据...');
  
  // 获取用户信息
  const navResp = await fetch('https://api.bilibili.com/x/web-interface/nav', {credentials: 'include'});
  const navData = await navResp.json();
  
  if (!navData.data || !navData.data.isLogin) {
    alert('请先登录B站！');
    return;
  }
  
  const mid = navData.data.mid;
  const uname = navData.data.uname;
  
  console.log('👤 用户:', uname);
  
  // 获取所有收藏夹
  const favResp = await fetch('https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid=' + mid, {credentials: 'include'});
  const favData = await favResp.json();
  
  const favList = favData.data.list || [];
  console.log('📚 找到', favList.length, '个收藏夹');
  
  // 获取每个收藏夹的视频
  const result = {
    user: { mid, uname, face: navData.data.face },
    shelves: [],
    exportedAt: new Date().toISOString()
  };
  
  for (let i = 0; i < favList.length; i++) {
    const fav = favList[i];
    console.log('  正在导出:', fav.title, '(' + (i+1) + '/' + favList.length + ')');
    
    const shelf = {
      id: fav.id,
      title: fav.title,
      cover: fav.cover,
      media_count: fav.media_count,
      videos: []
    };
    
    // 分页拉取所有视频
    let pn = 1;
    let hasMore = true;
    
    while (hasMore && pn <= 50) {
      const listResp = await fetch(
        'https://api.bilibili.com/x/v3/fav/resource/list?media_id=' + fav.id + '&pn=' + pn + '&ps=20&platform=web',
        {credentials: 'include'}
      );
      const listData = await listResp.json();
      
      if (listData.code === 0 && listData.data && listData.data.medias) {
        shelf.videos = shelf.videos.concat(listData.data.medias.map(m => ({
          bvid: m.bvid,
          aid: m.id,
          title: m.title,
          cover: m.cover,
          up: m.upper ? m.upper.name : '',
          up_mid: m.upper ? m.upper.mid : '',
          duration: m.duration,
          intro: m.intro,
          link: m.link,
          fav_time: m.fav_time
        })));
        hasMore = listData.data.has_more;
        pn++;
      } else {
        hasMore = false;
      }
      
      // 慢点，别触发限流
      await new Promise(r => setTimeout(r, 200));
    }
    
    result.shelves.push(shelf);
  }
  
  // 复制到剪贴板
  const jsonStr = JSON.stringify(result, null, 2);
  
  try {
    await navigator.clipboard.writeText(jsonStr);
    console.log('✅ 导出完成！数据已复制到剪贴板');
    console.log('📊 共', result.shelves.length, '个收藏夹，', result.shelves.reduce((s, f) => s + f.videos.length, 0), '个视频');
    alert('✅ 导出成功！\\n\\n共 ' + result.shelves.length + ' 个收藏夹，' + result.shelves.reduce((s, f) => s + f.videos.length, 0) + ' 个视频\\n\\n数据已复制到剪贴板，回到视架粘贴即可。');
  } catch (e) {
    console.log('📋 数据内容：');
    console.log(jsonStr);
    alert('导出完成，但无法自动复制到剪贴板。\\n\\n请手动复制控制台中的JSON数据。');
  }
})();
`.trim();
}

function copyExportScript() {
  const script = getExportScript();
  navigator.clipboard.writeText(script).then(() => {
    showToast('脚本已复制，去B站页面粘贴运行吧！');
  }).catch(() => {
    showToast('复制失败，请手动复制');
  });
}

function parseExportData() {
  const input = document.getElementById('exportDataInput').value.trim();
  if (!input) {
    showToast('请粘贴导出的数据');
    return;
  }

  let data;
  try {
    data = JSON.parse(input);
  } catch (e) {
    showToast('数据格式不正确，请确认粘贴的是完整的JSON');
    return;
  }

  if (!data.shelves || !Array.isArray(data.shelves)) {
    showToast('数据格式不正确，缺少 shelves 字段');
    return;
  }

  let totalVideos = 0;
  let totalShelves = 0;

  data.shelves.forEach(shelf => {
    if (!shelf.videos || shelf.videos.length === 0) return;

    const shelfId = createShelfFromFav(shelf.title);
    totalShelves++;

    const count = importVideosToShelf(
      shelf.videos.map(v => ({
        bvid: v.bvid,
        title: v.title,
        cover: v.cover,
        upper: { name: v.up },
        duration: v.duration,
        link: v.link,
        id: v.aid,
      })),
      shelfId
    );
    totalVideos += count;
  });

  showImportSuccess(`已导入 ${totalShelves} 个书架，共 ${totalVideos} 个视频`);
}

// ===== 设置 =====
function openSettings() {
  document.getElementById('settingsModal').classList.add('active');
}

function closeSettings() {
  document.getElementById('settingsModal').classList.remove('active');
}

// ===== 备份管理 =====

// 打开备份管理
function openBackupManager() {
  closeSettings();
  document.getElementById('backupModal').classList.add('active');
  loadBackupList();
}

function closeBackupManager() {
  document.getElementById('backupModal').classList.remove('active');
}

// 加载备份列表
function loadBackupList() {
  const listEl = document.getElementById('backupList');
  listEl.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--text-tertiary);">加载中...</div>';
  
  if (!window.SJDB) {
    listEl.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--text-tertiary);">数据库未初始化</div>';
    return;
  }
  
  SJDB.getAllBackups().then(backups => {
    if (backups.length === 0) {
      listEl.innerHTML = `
        <div style="padding: 40px; text-align: center; color: var(--text-tertiary);">
          <div style="font-size: 40px; margin-bottom: 12px;">📦</div>
          <p>还没有备份，点上面「立即备份」创建第一个备份吧</p>
        </div>
      `;
      return;
    }
    
    listEl.innerHTML = backups.map(bak => {
      const date = new Date(bak.createdAt);
      const dateStr = date.toLocaleString('zh-CN');
      const typeLabel = bak.type === 'auto' ? '🔄 自动备份' : '✋ 手动备份';
      const typeClass = bak.type === 'auto' ? 'backup-type-auto' : 'backup-type-manual';
      
      return `
        <div class="backup-item">
          <div class="backup-item-info">
            <div class="backup-item-icon">${bak.type === 'auto' ? '🔄' : '💾'}</div>
            <div>
              <div class="backup-item-name">${bak.name}</div>
              <div class="backup-item-meta">
                <span class="backup-type-badge ${typeClass}">${typeLabel}</span>
                <span>📚 ${bak.shelvesCount} 个书架</span>
                <span>🎬 ${bak.videosCount} 个视频</span>
                <span>🕐 ${dateStr}</span>
              </div>
            </div>
          </div>
          <div class="backup-item-actions">
            <button class="btn-primary btn-sm" onclick="restoreBackupConfirm('${bak.id}')">恢复</button>
            <button class="btn-secondary btn-sm" onclick="exportBackupFile('${bak.id}')">导出</button>
            <button class="btn-danger btn-sm" onclick="deleteBackupConfirm('${bak.id}')">删除</button>
          </div>
        </div>
      `;
    }).join('');
  }).catch(err => {
    listEl.innerHTML = `<div style="padding: 20px; text-align: center; color: #FF6B6B;">加载失败：${err.message}</div>`;
  });
}

// 创建手动备份
function createManualBackup() {
  const name = prompt('给备份起个名字吧：', `手动备份 - ${new Date().toLocaleString('zh-CN')}`);
  if (name === null) return;
  
  if (!window.SJDB) {
    showToast('数据库未初始化');
    return;
  }
  
  showToast('正在创建备份...');
  
  SJDB.createBackup(name || undefined, 'manual').then(backup => {
    showToast(`✅ 备份创建成功！`);
    loadBackupList();
  }).catch(err => {
    showToast('备份失败：' + err.message);
  });
}

// 恢复备份（确认）
function restoreBackupConfirm(id) {
  if (!confirm('⚠️ 恢复备份会覆盖当前所有数据！\n\n确定要恢复吗？建议先备份当前数据。')) {
    return;
  }
  
  showToast('正在恢复...');
  
  SJDB.restoreBackup(id).then(backup => {
    // 重新加载状态
    return SJDB.getAllData().then(data => {
      state.shelves = data.shelves || [];
      state.videos = data.videos || [];
      renderBookshelves();
      renderTagsCloud();
      closeBackupManager();
      showToast(`✅ 已恢复到「${backup.name}」`);
    });
  }).catch(err => {
    showToast('恢复失败：' + err.message);
  });
}

// 删除备份（确认）
function deleteBackupConfirm(id) {
  if (!confirm('确定要删除这个备份吗？')) return;
  
  SJDB.deleteBackup(id).then(() => {
    showToast('已删除');
    loadBackupList();
  }).catch(err => {
    showToast('删除失败：' + err.message);
  });
}

// 导出备份文件
function exportBackupFile(id) {
  SJDB.exportBackupFile(id).then(() => {
    showToast('已导出备份文件');
  }).catch(err => {
    showToast('导出失败：' + err.message);
  });
}

// 一键恢复备份（选文件后直接恢复，一步到位）
function quickRestoreBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  if (!window.SJDB) {
    showToast('数据库未初始化');
    return;
  }
  
  const step1 = confirm('⚡ 一键恢复备份\n\n确定要用这个文件恢复所有数据吗？\n\n当前数据会被完全覆盖。');
  if (!step1) {
    event.target.value = '';
    return;
  }
  
  showToast('正在导入并恢复...');
  
  SJDB.importBackupFile(file).then(backup => {
    return SJDB.restoreBackup(backup.id).then(() => {
      return SJDB.getAllData();
    }).then(data => {
      state.shelves = data.shelves;
      state.videos = data.videos;
      state.currentShelfId = null;
      state.currentVideoId = null;
      currentTag = null;
      
      renderBookshelves();
      renderTagsCloud();
      renderSyncStatus();
      
      closeSettings();
      showToast(`🎉 恢复成功！\n${backup.shelvesCount} 个书架 / ${backup.videosCount} 个视频`);
      goHome();
    });
  }).catch(err => {
    showToast('恢复失败：' + err.message);
  });
  
  event.target.value = '';
}

// 从文件导入备份
function importBackupFromFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  if (!window.SJDB) {
    showToast('数据库未初始化');
    return;
  }
  
  showToast('正在导入...');
  
  SJDB.importBackupFile(file).then(backup => {
    loadBackupList();
    
    // 导入成功后直接问用户要不要恢复
    const msg = `✅ 备份导入成功！\n\n📚 ${backup.shelvesCount} 个书架\n🎬 ${backup.videosCount} 个视频\n\n是否立即恢复这个备份？\n（会覆盖当前所有数据）`;
    
    if (confirm(msg)) {
      showToast('正在恢复...');
      SJDB.restoreBackup(backup.id).then(() => {
        return SJDB.getAllData();
      }).then(data => {
        state.shelves = data.shelves;
        state.videos = data.videos;
        state.currentShelfId = null;
        state.currentVideoId = null;
        currentTag = null;
        
        renderBookshelves();
        renderTagsCloud();
        renderSyncStatus();
        
        closeBackupManager();
        showToast('🎉 恢复成功！');
        goHome();
      }).catch(err => {
        showToast('恢复失败：' + err.message);
      });
    } else {
      showToast('备份已导入，可在列表中找到');
    }
  }).catch(err => {
    showToast('导入失败：' + err.message);
  });
  
  event.target.value = '';
}

// 自动备份（在重要操作前调用）
function autoBackup(reason) {
  if (!window.SJDB) return Promise.resolve(null);
  
  return SJDB.createBackup(`自动备份 - ${reason}`, 'auto').then(backup => {
    // 清理旧的自动备份
    SJDB.cleanupAutoBackups(10).catch(() => {});
    return backup;
  }).catch(() => {
    // 自动备份失败不影响主流程
    return null;
  });
}

// 一键清除所有数据
function confirmWipeAllData() {
  const step1 = confirm('⚠️ 你确定要清除所有数据吗？\\n\\n这会删除：\\n- 所有书架\\n- 所有视频\\n- 所有标签、笔记、观看状态\\n- 所有备份\\n\\n建议先导出备份文件！');
  if (!step1) return;
  
  const step2 = confirm('⚠️ 再次确认：真的要全部清除吗？\\n\\n清除后无法恢复，除非你有导出的备份文件。');
  if (!step2) return;
  
  const step3 = prompt('最后确认：请输入「清除全部」来继续');
  if (step3 !== '清除全部') {
    showToast('已取消');
    return;
  }
  
  // 执行清除
  showToast('正在清除...');
  
  const clearPromises = [];
  
  // 清除 IndexedDB 中的所有数据
  if (window.SJDB) {
    clearPromises.push(SJDB.clearAllData().catch(() => {}));
    // 清除所有备份
    clearPromises.push(SJDB.getAllBackups().then(backups => {
      return Promise.all(backups.map(b => SJDB.deleteBackup(b.id)));
    }).catch(() => {}));
  }
  
  // 清除 localStorage
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(SYNC_STATUS_KEY);
  localStorage.removeItem('shijia_import_data');
  localStorage.removeItem('shijia_sync_data');
  
  Promise.all(clearPromises).then(() => {
    // 重置状态
    state.shelves = [];
    state.videos = [];
    state.currentShelfId = null;
    state.currentVideoId = null;
    currentTag = null;
    
    // 重新渲染
    renderBookshelves();
    renderTagsCloud();
    renderSyncStatus();
    loadBackupList();
    
    closeBackupManager();
    showToast('🧹 已清除所有数据\\n\\n你可以导入备份文件来恢复');
  }).catch(err => {
    showToast('清除失败：' + err.message);
  });
}

function exportData() {
  const data = {
    shelves: state.shelves,
    videos: state.videos,
    exportedAt: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `shijia-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('数据已导出');
}

// 一键导入数据（选文件后直接导入，一步到位）
function quickImportData(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  if (!window.SJDB) {
    showToast('数据库未初始化');
    return;
  }
  
  const step1 = confirm('⚡ 一键导入数据\n\n确定要用这个文件覆盖所有数据吗？\n\n当前数据会被完全覆盖。');
  if (!step1) {
    event.target.value = '';
    return;
  }
  
  showToast('正在导入...');
  
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const jsonStr = e.target.result;
      const data = JSON.parse(jsonStr);
      
      if (!data.shelves || !data.videos) {
        showToast('文件格式不正确');
        return;
      }
      
      SJDB.saveAllData(data).then(() => {
        state.shelves = data.shelves;
        state.videos = data.videos;
        state.currentShelfId = null;
        state.currentVideoId = null;
        currentTag = null;
        
        renderBookshelves();
        renderTagsCloud();
        renderSyncStatus();
        
        closeSettings();
        showToast(`🎉 导入成功！\n${data.shelves.length} 个书架 / ${data.videos.length} 个视频`);
        goHome();
      }).catch(err => {
        showToast('导入失败：' + err.message);
      });
    } catch (err) {
      showToast('文件解析失败');
    }
  };
  reader.onerror = function() {
    showToast('读取文件失败');
  };
  reader.readAsText(file);
  
  event.target.value = '';
}

function resetData() {
  if (!confirm('确定要清空所有数据吗？此操作不可撤销。')) {
    return;
  }

  // 清空 localStorage
  localStorage.removeItem(STORAGE_KEY);

  // 清空 IndexedDB
  const clearPromise = window.SJDB ? SJDB.clearAllData() : Promise.resolve();

  clearPromise.then(() => {
    state.shelves = [];
    state.videos = [];
    state.currentShelfId = null;
    initSampleData();
    renderBookshelves();
    showToast('已重置为示例数据');
  });
}

function toggleDarkMode() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (isDark) {
    document.documentElement.removeAttribute('data-theme');
    localStorage.setItem(THEME_KEY, 'light');
  } else {
    document.documentElement.setAttribute('data-theme', 'dark');
    localStorage.setItem(THEME_KEY, 'dark');
  }
}

// ===== Toast =====
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2000);
}

// ===== 键盘快捷键 =====
document.addEventListener('keydown', (e) => {
  // 按 V 快速添加视频
  if (e.key === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const activeEl = document.activeElement;
    if (activeEl.tagName !== 'INPUT' && activeEl.tagName !== 'TEXTAREA' && activeEl.tagName !== 'SELECT') {
      e.preventDefault();
      openAddModal();
    }
  }

  // ESC 关闭弹窗
  if (e.key === 'Escape') {
    if (document.getElementById('theater').classList.contains('active')) {
      closeTheater();
    } else {
      closeAddModal();
      closeNewShelfModal();
      closeSettings();
      closeShelfMenu();
    }
  }
});

// 启动
// 检查URL参数是否需要强制重置数据
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('reset') === '1') {
  localStorage.removeItem(STORAGE_KEY);
}

// 检查是否有 Bookmarklet 快速同步的数据
function checkQuickSync() {
  if (urlParams.get('quicksync') !== '1') return false;
  
  const importData = localStorage.getItem('shijia_import_data') || sessionStorage.getItem('shijia_import_data');
  if (!importData) return false;

  try {
    const data = JSON.parse(importData);
    if (data.shelves && data.videos && (data.source === 'bilibili-bookmarklet' || data.source === 'bilibili')) {
      const normalized = normalizeBiliData(data);
      const newCount = doQuickImport(normalized);
      
      // 清除临时数据
      localStorage.removeItem('shijia_import_data');
      localStorage.removeItem('shijia_sync_data');
      sessionStorage.removeItem('shijia_import_data');
      sessionStorage.removeItem('shijia_sync_data');
      
      // 记录同步
      recordSync(newCount, normalized.videos.length);
      
      if (newCount > 0) {
        showToast(`⚡ 快速同步完成！新增 ${newCount} 个视频\n\n你的标签、笔记、观看状态都已保留`);
      } else {
        showToast('✅ 已经是最新的了，没有新视频');
      }
      
      return true;
    }
  } catch (e) {
    console.warn('快速同步失败', e);
    showToast('快速同步失败：' + e.message);
  }
  return false;
}

// 检查是否有 Bookmarklet 导入的数据
function checkBookmarkletImport() {
  const importData = localStorage.getItem('shijia_import_data') || sessionStorage.getItem('shijia_import_data');
  if (!importData) return false;

  try {
    const data = JSON.parse(importData);
    if (data.shelves && data.videos && data.source === 'bilibili-bookmarklet') {
      // 显示导入确认
      if (confirm(`📚 检测到从B站导入的数据\n\n${data.shelves.length} 个收藏夹\n${data.videos.length} 个视频\n\n是否导入到视架？\n（会与现有数据合并）`)) {
        const normalized = normalizeBiliData(data);
        const newCount = doQuickImport(normalized);
        recordSync(newCount, normalized.videos.length);
        // 清除临时数据
        localStorage.removeItem('shijia_import_data');
        sessionStorage.removeItem('shijia_import_data');
        return true;
      }
    }
  } catch (e) {
    console.warn('解析导入数据失败', e);
  }
  return false;
}

// 导入 Bookmarklet 数据（增量导入，保留本地用户数据）
function importBookmarkletData(data) {
  let stats = {
    newShelves: 0,
    updatedShelves: 0,
    newVideos: 0,
    updatedVideos: 0,
    unchangedVideos: 0,
  };

  data.shelves.forEach(shelf => {
    // 检查书架是否已存在（按B站ID匹配）
    let existingShelf = state.shelves.find(s => s.bili_id === shelf.bili_id);
    if (!existingShelf) {
      // 新建书架
      const newShelf = {
        id: 's_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        name: shelf.name,
        emoji: shelf.emoji || '📚',
        color: shelf.color || '#4A7CFF',
        createdAt: shelf.createdAt || Date.now(),
        bili_id: shelf.bili_id,
      };
      state.shelves.push(newShelf);
      existingShelf = newShelf;
      stats.newShelves++;
    } else {
      // 书架已存在：更新名称（如果B站那边改了），但保留用户自定义的emoji和color
      if (existingShelf.name !== shelf.name) {
        existingShelf.name = shelf.name;
        stats.updatedShelves++;
      }
    }

    // 处理该书架的视频
    const shelfVideos = data.videos.filter(v => v.shelfId === shelf.id);
    const existingVideosInShelf = state.videos.filter(v => v.shelfId === existingShelf.id);
    const existingVideoMap = new Map();
    existingVideosInShelf.forEach(v => existingVideoMap.set(v.bvid, v));

    shelfVideos.forEach(v => {
      const existingVideo = existingVideoMap.get(v.bvid);
      if (!existingVideo) {
        // 新视频：直接添加
        const newVideo = {
          ...v,
          id: 'v_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
          shelfId: existingShelf.id,
          // 初始化用户字段
          status: v.status || 'unwatched',
          notes: v.notes || '',
          tags: v.tags || [],
        };
        state.videos.push(newVideo);
        stats.newVideos++;
      } else {
        // 视频已存在：增量更新，保留用户数据
        const userFields = {
          status: existingVideo.status,      // 观看状态
          notes: existingVideo.notes,        // 笔记
          tags: existingVideo.tags,          // 标签
          rating: existingVideo.rating,      // 评分
          progress: existingVideo.progress,  // 播放进度
          lastWatchedAt: existingVideo.lastWatchedAt, // 上次观看时间
          userAddedAt: existingVideo.userAddedAt,     // 用户添加时间
        };

        // 检查是否有字段需要更新
        let changed = false;
        const fieldsToCheck = ['title', 'cover', 'up', 'duration', 'play', 'danmaku', 'collect', 'intro', 'pubtime'];
        
        fieldsToCheck.forEach(field => {
          if (v[field] !== undefined && v[field] !== existingVideo[field]) {
            existingVideo[field] = v[field];
            changed = true;
          }
        });

        // 确保用户字段存在（兼容旧数据）
        Object.keys(userFields).forEach(key => {
          if (existingVideo[key] === undefined) {
            existingVideo[key] = userFields[key];
          }
        });

        if (changed) {
          stats.updatedVideos++;
        } else {
          stats.unchangedVideos++;
        }
      }
    });
  });

  saveData().then(() => {
    let msg = '✅ 导入完成！\n';
    if (stats.newShelves > 0) msg += `📚 新书架: ${stats.newShelves} 个\n`;
    if (stats.updatedShelves > 0) msg += `📝 更新书架: ${stats.updatedShelves} 个\n`;
    if (stats.newVideos > 0) msg += `🎬 新视频: ${stats.newVideos} 个\n`;
    if (stats.updatedVideos > 0) msg += `🔄 更新视频: ${stats.updatedVideos} 个\n`;
    if (stats.unchangedVideos > 0) msg += `⏩ 无变化: ${stats.unchangedVideos} 个\n`;
    msg += '\n💡 你的笔记、观看状态、标签都已保留';
    
    showToast(msg);
    renderBookshelves();
    populateShelfSelect();
  });
}

init();

// 页面加载完成后检查导入数据
window.addEventListener('load', () => {
  setTimeout(() => {
    // 快速同步优先
    if (!checkQuickSync()) {
      checkBookmarkletImport();
    }
    // 检查是否有对比数据
    checkSyncCompareData();
  }, 500);
});

// ===== 同步对比功能 =====
let syncCompareResult = null;
let currentSyncShelfIndex = -1;
let currentSyncDetailTab = 'added';

// 自动检测并统一转换B站数据格式
// 支持三种格式：
// 1. Bookmarklet格式: { shelves: [{id, name, bili_id, ...}], videos: [{bvid, shelfId, ...}] }
// 2. 嵌入式格式: { shelves: [{id, title, videos: [...]}] }  (如 bili_export_data.json)
// 3. 数组格式: 直接是视频数组
function normalizeBiliData(inputData) {
  // 情况1：已经是标准格式（有shelves和videos顶层数组）
  if (inputData.shelves && inputData.videos && Array.isArray(inputData.videos)) {
    // 检查shelf是否有bili_id，没有的话用id作为bili_id
    const shelves = inputData.shelves.map(s => ({
      id: s.id || s.bili_id || String(Math.random()),
      name: s.name || s.title || '未命名收藏夹',
      bili_id: s.bili_id || s.id || null,
      emoji: s.emoji || '📚',
      color: s.color || '#4A7CFF',
      media_count: s.media_count || 0,
    }));
    const videos = inputData.videos.map(v => ({
      id: v.id || v.bvid || String(Math.random()),
      bvid: v.bvid || '',
      aid: v.aid || '',
      title: v.title || '无标题',
      cover: v.cover || v.pic || '',
      up: v.up || v.upper || v.owner || '',
      duration: v.duration || 0,
      shelfId: v.shelfId || v.fav_id || '',
    }));
    return { shelves, videos, source: inputData.source || 'unknown' };
  }

  // 情况2：嵌入式格式（shelves里每个都有videos数组）
  if (inputData.shelves && Array.isArray(inputData.shelves) && inputData.shelves[0] && inputData.shelves[0].videos) {
    const shelves = [];
    const videos = [];
    let shelfIndex = 0;
    
    inputData.shelves.forEach(s => {
      const shelfId = 's' + shelfIndex;
      const biliId = s.id || s.bili_id || s.media_id || null;
      
      shelves.push({
        id: shelfId,
        name: s.title || s.name || '未命名收藏夹',
        bili_id: biliId,
        emoji: '📚',
        color: '#4A7CFF',
        media_count: s.media_count || (s.videos ? s.videos.length : 0),
      });
      
      if (s.videos && Array.isArray(s.videos)) {
        s.videos.forEach(v => {
          videos.push({
            id: v.bvid || v.aid || String(Math.random()),
            bvid: v.bvid || '',
            aid: v.aid || '',
            title: v.title || v.name || '无标题',
            cover: v.cover || v.pic || v.image || '',
            up: v.up || v.upper || (v.owner && v.owner.name) || '',
            duration: v.duration || v.length || 0,
            shelfId: shelfId,
          });
        });
      }
      shelfIndex++;
    });
    
    return { shelves, videos, source: 'embedded-format' };
  }

  // 情况3：直接是视频数组
  if (Array.isArray(inputData)) {
    const shelves = [{
      id: 's0',
      name: '导入视频',
      bili_id: null,
      emoji: '📁',
      color: '#4A7CFF',
      media_count: inputData.length,
    }];
    const videos = inputData.map(v => ({
      id: v.bvid || v.aid || String(Math.random()),
      bvid: v.bvid || '',
      aid: v.aid || '',
      title: v.title || v.name || '无标题',
      cover: v.cover || v.pic || '',
      up: v.up || v.upper || '',
      duration: v.duration || 0,
      shelfId: 's0',
    }));
    return { shelves, videos, source: 'video-array' };
  }

  // 不认识的格式
  throw new Error('无法识别的数据格式，请检查是否是有效的B站收藏数据');
}

function openSyncCheckModal() {
  document.getElementById('syncCheckModal').classList.add('active');
  document.getElementById('syncStep1').style.display = 'block';
  document.getElementById('syncStep2').style.display = 'none';
  document.getElementById('syncDetail').style.display = 'none';
  document.getElementById('syncDataInput').value = '';
  syncCompareResult = null;
}

function closeSyncCheckModal() {
  document.getElementById('syncCheckModal').classList.remove('active');
}

// 检查是否有从 Bookmarklet 传来的对比数据
function checkSyncCompareData() {
  const syncData = localStorage.getItem('shijia_sync_data') || sessionStorage.getItem('shijia_sync_data');
  if (!syncData) return;

  try {
    const rawData = JSON.parse(syncData);
    // 用normalizeBiliData统一格式
    const data = normalizeBiliData(rawData);
    if (data.shelves && data.videos && data.shelves.length > 0) {
      if (confirm('📊 检测到从B站获取的数据\n\n是否立即进行同步对比？')) {
        localStorage.removeItem('shijia_sync_data');
        sessionStorage.removeItem('shijia_sync_data');
        openSyncCheckModal();
        setTimeout(() => {
          doSyncCompareWithData(data);
        }, 300);
      }
    }
  } catch (e) {
    console.warn('解析对比数据失败', e);
  }
}

// 执行对比（从输入框获取数据）
function doSyncCompare() {
  const input = document.getElementById('syncDataInput').value.trim();
  if (!input) {
    showToast('请粘贴B站导出数据');
    return;
  }

  try {
    const rawData = JSON.parse(input);
    const data = normalizeBiliData(rawData);
    if (!data.shelves || data.shelves.length === 0) {
      showToast('未找到收藏夹数据');
      return;
    }
    doSyncCompareWithData(data);
  } catch (e) {
    showToast('数据解析失败：' + e.message);
    console.error('对比数据解析失败', e);
  }
}

// 执行对比（核心逻辑）
function doSyncCompareWithData(biliData) {
  const result = {
    overview: {
      biliShelves: 0,
      localShelves: 0,
      biliTotalVideos: 0,
      localTotalVideos: 0,
      totalAdded: 0,
      totalRemoved: 0,
      totalSame: 0,
    },
    shelves: [],
  };

  // 获取视频的唯一标识（优先bvid，其次aid）
  function getVideoKey(v) {
    return v.bvid || ('aid:' + v.aid) || v.id || String(Math.random());
  }

  // 查找本地对应书架（优先按B站ID匹配，其次按名称模糊匹配）
  function findLocalShelf(biliShelf) {
    // 1. 优先按 bili_id 精确匹配
    if (biliShelf.bili_id) {
      const exact = state.shelves.find(s => s.bili_id === biliShelf.bili_id);
      if (exact) return exact;
    }
    
    // 2. 按名称精确匹配（忽略空格和大小写）
    const biliName = (biliShelf.name || '').trim().toLowerCase();
    if (biliName) {
      const nameMatch = state.shelves.find(s => 
        (s.name || '').trim().toLowerCase() === biliName
      );
      if (nameMatch) return nameMatch;
    }
    
    return null;
  }

  // 遍历B站的每个收藏夹
  biliData.shelves.forEach((biliShelf, index) => {
    const biliVideos = biliData.videos.filter(v => v.shelfId === biliShelf.id);
    
    // 查找本地对应书架
    const localShelf = findLocalShelf(biliShelf);
    const localVideos = localShelf ? state.videos.filter(v => v.shelfId === localShelf.id) : [];
    
    const biliKeys = new Set(biliVideos.map(v => getVideoKey(v)));
    const localKeys = new Set(localVideos.map(v => getVideoKey(v)));
    
    // 计算差异
    const addedVideos = biliVideos.filter(v => !localKeys.has(getVideoKey(v)));
    const removedVideos = localVideos.filter(v => !biliKeys.has(getVideoKey(v)));
    const sameCount = biliVideos.filter(v => localKeys.has(getVideoKey(v))).length;
    
    // 判断状态
    let status = 'synced';
    if (!localShelf) {
      status = 'added'; // B站新增的收藏夹
    } else if (addedVideos.length > 0 || removedVideos.length > 0) {
      status = 'diff';
    }
    
    // sameVideos 用本地数据来填充，方便查看
    const sameVideos = localVideos.filter(v => biliKeys.has(getVideoKey(v)));
    
    result.shelves.push({
      biliShelf: biliShelf,
      localShelf: localShelf,
      biliCount: biliVideos.length,
      localCount: localVideos.length,
      added: addedVideos,
      removed: removedVideos,
      same: sameVideos,
      sameCount: sameCount,
      status: status,
    });
    
    result.overview.biliTotalVideos += biliVideos.length;
    result.overview.localTotalVideos += localVideos.length;
    result.overview.totalAdded += addedVideos.length;
    result.overview.totalRemoved += removedVideos.length;
    result.overview.totalSame += sameCount;
  });
  
  // 检查本地有但B站没有的书架（可能被删除了）
  const matchedLocalShelfIds = new Set();
  result.shelves.forEach(item => {
    if (item.localShelf) {
      matchedLocalShelfIds.add(item.localShelf.id);
    }
  });
  
  state.shelves.forEach(localShelf => {
    if (matchedLocalShelfIds.has(localShelf.id)) return; // 已经匹配过了
    
    // 只考虑有bili_id的书架（来自B站的）
    if (localShelf.bili_id) {
      const localVideos = state.videos.filter(v => v.shelfId === localShelf.id);
      result.shelves.push({
        biliShelf: null,
        localShelf: localShelf,
        biliCount: 0,
        localCount: localVideos.length,
        added: [],
        removed: localVideos,
        same: [],
        sameCount: 0,
        status: 'removed',
      });
      result.overview.localTotalVideos += localVideos.length;
      result.overview.totalRemoved += localVideos.length;
    }
  });
  
  result.overview.biliShelves = biliData.shelves.length;
  result.overview.localShelves = state.shelves.filter(s => s.bili_id).length;
  
  syncCompareResult = result;
  renderSyncResult();
  
  // 显示结果页
  document.getElementById('syncStep1').style.display = 'none';
  document.getElementById('syncStep2').style.display = 'block';
}

// 渲染对比结果
function renderSyncResult() {
  if (!syncCompareResult) return;
  const r = syncCompareResult;
  
  // 总览
  document.getElementById('syncOverview').innerHTML = `
    <div class="sync-overview-card added">
      <div class="sync-overview-num">+${r.overview.totalAdded}</div>
      <div class="sync-overview-label">B站新增视频</div>
    </div>
    <div class="sync-overview-card removed">
      <div class="sync-overview-num">${r.overview.totalRemoved}</div>
      <div class="sync-overview-label">本地独有（B站已删）</div>
    </div>
    <div class="sync-overview-card same">
      <div class="sync-overview-num">${r.overview.totalSame}</div>
      <div class="sync-overview-label">两边一致</div>
    </div>
  `;
  
  // 书架列表
  const shelfList = document.getElementById('syncShelfList');
  shelfList.innerHTML = r.shelves.map((item, i) => {
    const shelf = item.biliShelf || item.localShelf;
    const name = shelf.name;
    const emoji = shelf.emoji || '📚';
    const statusText = {
      'synced': '已同步',
      'added': 'B站新增',
      'removed': 'B站已删',
      'diff': '有差异',
    }[item.status];
    
    const diffInfo = item.status === 'synced' ? '' : 
      item.status === 'added' ? `(+${item.added.length})` :
      item.status === 'removed' ? `(-${item.removed.length})` :
      `(+${item.added.length}/-${item.removed.length})`;
    
    return `
      <div class="sync-shelf-item" onclick="showSyncDetail(${i})">
        <div class="sync-shelf-emoji">${emoji}</div>
        <div class="sync-shelf-info">
          <div class="sync-shelf-name">${name}</div>
          <div class="sync-shelf-count">
            B站: ${item.biliCount} · 本地: ${item.localCount}
          </div>
        </div>
        <div class="sync-shelf-status">
          <span class="sync-status-badge ${item.status}">${statusText} ${diffInfo}</span>
        </div>
        <div class="sync-shelf-arrow">›</div>
      </div>
    `;
  }).join('');
}

// 显示差异详情
function showSyncDetail(index) {
  if (!syncCompareResult) return;
  currentSyncShelfIndex = index;
  currentSyncDetailTab = 'added';
  
  const item = syncCompareResult.shelves[index];
  const shelf = item.biliShelf || item.localShelf;
  
  document.getElementById('syncDetailTitle').textContent = shelf.name;
  document.getElementById('syncAddedCount').textContent = item.added.length;
  document.getElementById('syncRemovedCount').textContent = item.removed.length;
  document.getElementById('syncSameCount').textContent = item.same.length;
  
  // 更新标签状态
  document.querySelectorAll('.sync-detail-tab').forEach((tab, i) => {
    const tabs = ['added', 'removed', 'same'];
    tab.classList.toggle('active', tabs[i] === currentSyncDetailTab);
  });
  
  renderSyncDetailList();
  document.getElementById('syncDetail').style.display = 'block';
}

function hideSyncDetail() {
  document.getElementById('syncDetail').style.display = 'none';
  currentSyncShelfIndex = -1;
}

function switchSyncDetailTab(tab) {
  currentSyncDetailTab = tab;
  document.querySelectorAll('.sync-detail-tab').forEach((el, i) => {
    const tabs = ['added', 'removed', 'same'];
    el.classList.toggle('active', tabs[i] === tab);
  });
  renderSyncDetailList();
}

function renderSyncDetailList() {
  if (!syncCompareResult || currentSyncShelfIndex < 0) return;
  
  const item = syncCompareResult.shelves[currentSyncShelfIndex];
  let videos = [];
  
  if (currentSyncDetailTab === 'added') {
    videos = item.added;
  } else if (currentSyncDetailTab === 'removed') {
    videos = item.removed;
  } else {
    videos = item.same;
  }
  
  const list = document.getElementById('syncDetailList');
  
  if (videos.length === 0) {
    list.innerHTML = `<div style="padding:40px;text-align:center;color:var(--text-tertiary);">暂无数据</div>`;
    return;
  }
  
  list.innerHTML = videos.map(v => `
    <div class="sync-video-item">
      <div class="sync-video-thumb">
        <img src="${v.cover || ''}" alt="${v.title}" loading="lazy" onerror="this.style.display='none'">
      </div>
      <div class="sync-video-info">
        <div class="sync-video-title">${v.title || '无标题'}</div>
        <div class="sync-video-up">${v.up || ''} · ${v.duration || ''}</div>
      </div>
    </div>
  `).join('');
}

// 从对比结果一键同步（导入新增的）
function syncFromCompare() {
  if (!syncCompareResult) return;
  
  if (!confirm(`将导入 B站新增的 ${syncCompareResult.overview.totalAdded} 个视频\n\n是否继续？`)) {
    return;
  }
  
  // 构造导入数据（只包含新增的）
  const importData = {
    source: 'sync-compare',
    shelves: [],
    videos: [],
  };
  
  syncCompareResult.shelves.forEach(item => {
    if (item.biliShelf && (item.status === 'added' || item.status === 'diff')) {
      // 确保新增书架有正确的格式
      const shelfData = {
        id: item.biliShelf.id,
        name: item.biliShelf.name,
        bili_id: item.biliShelf.bili_id,
        emoji: item.biliShelf.emoji || '📚',
        color: item.biliShelf.color || '#4A7CFF',
      };
      importData.shelves.push(shelfData);
      
      // 给新增视频加上正确的 shelfId
      item.added.forEach(v => {
        importData.videos.push({
          ...v,
          shelfId: item.biliShelf.id,
        });
      });
    }
  });
  
  if (importData.videos.length === 0) {
    showToast('没有需要同步的新视频');
    return;
  }
  
  // 使用现有的导入函数
  importBookmarkletData(importData);
  closeSyncCheckModal();
}

// ===== PWA Service Worker 注册 =====
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then((registration) => {
        console.log('[PWA] Service Worker 注册成功:', registration.scope);

        // 检测新版本
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // 有新版本可用，显示更新提示
              showToast('有新版本可用，刷新页面以更新');
            }
          });
        });
      })
      .catch((error) => {
        console.warn('[PWA] Service Worker 注册失败:', error);
      });
  });
}

// ===== PWA 安装提示 =====
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  // 阻止自动弹出安装提示
  e.preventDefault();
  deferredPrompt = e;
  console.log('[PWA] 可以安装应用了');

  // 显示自定义安装提示（延迟一点，避免打扰用户）
  setTimeout(() => {
    showInstallPrompt();
  }, 5000);
});

function showInstallPrompt() {
  if (!deferredPrompt) return;
  if (localStorage.getItem('pwa_install_dismissed')) return;

  const prompt = document.createElement('div');
  prompt.className = 'pwa-install-prompt';
  prompt.id = 'pwaInstallPrompt';
  prompt.innerHTML = `
    <p>📱 把视架添加到主屏幕，随时查看你的收藏</p>
    <button onclick="installPWA()">安装</button>
    <button class="pwa-close" onclick="dismissInstallPrompt()">✕</button>
  `;
  document.body.appendChild(prompt);
}

function installPWA() {
  if (!deferredPrompt) return;

  deferredPrompt.prompt();
  deferredPrompt.userChoice.then((choiceResult) => {
    if (choiceResult.outcome === 'accepted') {
      console.log('[PWA] 用户接受安装');
    }
    deferredPrompt = null;
  });

  dismissInstallPrompt();
}

function dismissInstallPrompt() {
  const prompt = document.getElementById('pwaInstallPrompt');
  if (prompt) {
    prompt.style.animation = 'slideUp 0.3s reverse';
    setTimeout(() => prompt.remove(), 300);
  }
  localStorage.setItem('pwa_install_dismissed', '1');
}

// 安装成功回调
window.addEventListener('appinstalled', () => {
  console.log('[PWA] 应用已安装');
  deferredPrompt = null;
  showToast('🎉 视架已安装到主屏幕');
});

// ===== 标签系统 =====
let currentTag = null;

// 获取所有标签及统计
function getAllTags() {
  const tagCount = {};
  state.videos.forEach(v => {
    if (v.tags && Array.isArray(v.tags)) {
      v.tags.forEach(t => {
        tagCount[t] = (tagCount[t] || 0) + 1;
      });
    }
  });
  // 按数量排序
  return Object.entries(tagCount)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count }));
}

// 渲染主页标签云
function renderTagsCloud() {
  const tags = getAllTags();
  const container = document.getElementById('tagsCloud');
  const section = document.getElementById('tagsSection');
  
  if (!container || !section) return;
  
  if (tags.length === 0) {
    section.style.display = 'none';
    return;
  }
  
  section.style.display = 'block';
  
  // 只显示前20个常用标签
  const displayTags = tags.slice(0, 20);
  
  container.innerHTML = displayTags.map(tag => {
    // 根据数量决定大小
    let size = 'tag-sm';
    if (tag.count >= 50) size = 'tag-xl';
    else if (tag.count >= 20) size = 'tag-lg';
    else if (tag.count >= 5) size = 'tag-md';
    return `
      <span class="tag-cloud-item ${size}" onclick="openTagPage('${tag.name}')">
        ${tag.name} <span class="tag-count">${tag.count}</span>
      </span>
    `;
  }).join('');
}

// 打开标签页面
function openTagPage(tagName) {
  currentTag = tagName;
  
  const videos = state.videos.filter(v => 
    v.tags && v.tags.includes(tagName)
  );
  
  document.getElementById('tagPageTitle').textContent = `🏷️ ${tagName}`;
  document.getElementById('tagPageSubtitle').textContent = `${videos.length} 个视频`;
  
  // 渲染视频列表
  const grid = document.getElementById('tagVideoGrid');
  const empty = document.getElementById('tagEmpty');
  
  if (videos.length === 0) {
    grid.style.display = 'none';
    empty.style.display = 'block';
  } else {
    grid.style.display = 'grid';
    empty.style.display = 'none';
    grid.innerHTML = videos.map(v => `
      <div class="video-card" onclick="playVideo('${v.id}')">
        <div class="video-thumb">
          <img src="${v.cover}" alt="${v.title}" loading="lazy" onload="this.classList.add('loaded')" onerror="this.classList.add('loaded');this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 320 200%22><rect fill=%22%23e5e7eb%22 width=%22320%22 height=%22200%22/><text x=%22160%22 y=%22105%22 font-size=%2240%22 text-anchor=%22middle%22 fill=%22%239ca3af%22>🎬</text></svg>'">
          <span class="video-duration">${v.duration}</span>
          ${v.status !== 'unwatched' ? `<span class="video-status-badge ${v.status}">${statusText(v.status)}</span>` : ''}
          <div class="video-play-overlay"><div class="play-icon">▶</div></div>
        </div>
        <div class="video-title">${v.title}</div>
        <div class="video-up">${v.up}</div>
        ${v.tags && v.tags.length > 0 ? `
          <div class="video-tags">
            ${v.tags.slice(0, 3).map(t => `<span class="video-tag">${t}</span>`).join('')}
          </div>
        ` : ''}
      </div>
    `).join('');
  }
  
  showPage('tag');
}

// ===== 视频详情里的标签管理 =====
let tagEditorOpen = false;

function toggleTagEditor() {
  tagEditorOpen = !tagEditorOpen;
  const panel = document.getElementById('theaterTags');
  if (tagEditorOpen) {
    panel.classList.add('active');
    renderTheaterTags();
  } else {
    panel.classList.remove('active');
  }
}

function renderTheaterTags() {
  const video = state.videos.find(v => v.id === state.currentVideoId);
  if (!video) return;
  
  const container = document.getElementById('theaterTagsList');
  const tags = video.tags || [];
  
  if (tags.length === 0) {
    container.innerHTML = '<div style="padding: 16px; text-align: center; color: var(--text-tertiary); font-size: 14px;">还没有标签，输入标签名添加</div>';
    return;
  }
  
  container.innerHTML = tags.map(t => `
    <span class="video-tag tag-removable" onclick="removeTagFromVideo('${t}')">
      ${t} <span class="tag-remove">×</span>
    </span>
  `).join('');
}

function addTagToVideo() {
  const input = document.getElementById('newTagInput');
  const tagName = input.value.trim();
  
  if (!tagName) {
    showToast('请输入标签名');
    return;
  }
  
  const video = state.videos.find(v => v.id === state.currentVideoId);
  if (!video) return;
  
  if (!video.tags) video.tags = [];
  
  if (video.tags.includes(tagName)) {
    showToast('这个标签已经有了');
    return;
  }
  
  video.tags.push(tagName);
  saveData();
  input.value = '';
  renderTheaterTags();
  showToast(`已添加标签：${tagName}`);
}

function removeTagFromVideo(tagName) {
  const video = state.videos.find(v => v.id === state.currentVideoId);
  if (!video || !video.tags) return;
  
  video.tags = video.tags.filter(t => t !== tagName);
  saveData();
  renderTheaterTags();
  showToast(`已移除标签：${tagName}`);
}

// 重写playVideo以初始化标签状态
const _originalPlayVideo = playVideo;
playVideo = function(videoId) {
  _originalPlayVideo(videoId);
  tagEditorOpen = false;
  const panel = document.getElementById('theaterTags');
  if (panel) panel.classList.remove('active');
};

// ===== 标签管理弹窗 =====
function openTagManager() {
  document.getElementById('tagManagerModal').classList.add('active');
  renderTagManager();
}

function closeTagManager() {
  document.getElementById('tagManagerModal').classList.remove('active');
}

function renderTagManager() {
  const tags = getAllTags();
  
  // 统计
  const totalTags = tags.length;
  const totalTaggedVideos = state.videos.filter(v => v.tags && v.tags.length > 0).length;
  
  document.getElementById('tagManagerStats').innerHTML = `
    <div class="tag-stats-row">
      <div class="tag-stat-item">
        <div class="tag-stat-num">${totalTags}</div>
        <div class="tag-stat-label">标签数</div>
      </div>
      <div class="tag-stat-item">
        <div class="tag-stat-num">${totalTaggedVideos}</div>
        <div class="tag-stat-label">已打标签视频</div>
      </div>
      <div class="tag-stat-item">
        <div class="tag-stat-num">${state.videos.length}</div>
        <div class="tag-stat-label">总视频数</div>
      </div>
    </div>
  `;
  
  const list = document.getElementById('tagManagerList');
  
  if (tags.length === 0) {
    list.innerHTML = '<div style="padding: 20px; text-align: center; color: var(--text-tertiary);">还没有标签，去视频详情页添加吧</div>';
    return;
  }
  
  list.innerHTML = tags.map(tag => `
    <div class="tag-manager-item">
      <div class="tag-manager-info">
        <span class="video-tag">${tag.name}</span>
        <span class="tag-manager-count">${tag.count} 个视频</span>
      </div>
      <div class="tag-manager-actions">
        <button class="btn-secondary btn-sm" onclick="openTagPage('${tag.name}'); closeTagManager();">查看</button>
        <button class="btn-danger btn-sm" onclick="renameTagPrompt('${tag.name}')">重命名</button>
        <button class="btn-danger btn-sm" onclick="deleteTagPrompt('${tag.name}')">删除</button>
      </div>
    </div>
  `).join('');
}

function createNewTag() {
  const input = document.getElementById('newTagNameInput');
  const tagName = input.value.trim();
  
  if (!tagName) {
    showToast('请输入标签名');
    return;
  }
  
  const tags = getAllTags();
  if (tags.find(t => t.name === tagName)) {
    showToast('这个标签已经存在了');
    return;
  }
  
  // 创建空标签（没有视频的标签可以先创建着）
  showToast(`标签「${tagName}」已创建，去视频详情页添加吧`);
  input.value = '';
  renderTagManager();
}

function renameTagPrompt(oldName) {
  const newName = prompt(`将标签「${oldName}」重命名为：`, oldName);
  if (!newName || newName === oldName) return;
  
  const trimmed = newName.trim();
  if (!trimmed) {
    showToast('标签名不能为空');
    return;
  }
  
  // 检查是否重名
  const tags = getAllTags();
  if (tags.find(t => t.name === trimmed)) {
    showToast('已存在同名标签');
    return;
  }
  
  // 批量更新所有视频的标签
  state.videos.forEach(v => {
    if (v.tags && v.tags.includes(oldName)) {
      v.tags = v.tags.map(t => t === oldName ? trimmed : t);
    }
  });
  
  saveData();
  renderTagManager();
  renderTagsCloud();
  showToast(`已重命名为「${trimmed}」`);
}

function deleteTagPrompt(tagName) {
  const tags = getAllTags();
  const tag = tags.find(t => t.name === tagName);
  const count = tag ? tag.count : 0;
  
  if (!confirm(`确定要删除标签「${tagName}」吗？\n\n将从 ${count} 个视频中移除此标签，视频本身不会被删除。`)) {
    return;
  }
  
  // 从所有视频中移除该标签
  state.videos.forEach(v => {
    if (v.tags) {
      v.tags = v.tags.filter(t => t !== tagName);
    }
  });
  
  saveData();
  renderTagManager();
  renderTagsCloud();
  showToast(`已删除标签「${tagName}」`);
}

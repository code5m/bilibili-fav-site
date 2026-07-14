/**
 * 视架 - B站收藏夹一键导入 Bookmarklet
 * 
 * 使用方法：
 * 1. 把下面的代码保存为书签（在浏览器书签管理器中新建书签，URL粘贴代码）
 * 2. 在B站收藏夹页面点击书签
 * 3. 自动提取所有收藏夹数据并跳转到视架网站导入
 * 
 * 注意：这是开发用的源码，Bookmarklet 需要压缩成一行
 */

(function() {
  'use strict';

  // 视架网站地址（用户使用时改成自己的地址）
  const SHIJIA_URL = 'http://localhost:8080';
  
  // API 配置
  const API_BASE = 'https://api.bilibili.com';
  const FAV_LIST_API = '/x/v3/fav/folder/created/list-all?up_mid=';
  const FAV_RESOURCE_API = '/x/v3/fav/resource/list';
  const USER_INFO_API = '/x/space/wbi/acc/info?mid=';
  
  // 每页数量
  const PAGE_SIZE = 20;
  // 请求间隔（毫秒）
  const REQUEST_DELAY = 300;
  
  // 创建浮动提示框
  function createToast() {
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(0,0,0,0.85);
      color: white;
      padding: 16px 24px;
      border-radius: 12px;
      z-index: 99999;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 14px;
      max-width: 400px;
      text-align: center;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    `;
    document.body.appendChild(toast);
    return toast;
  }
  
  function showToast(msg, duration = 0) {
    const toast = createToast();
    toast.innerHTML = msg;
    if (duration > 0) {
      setTimeout(() => toast.remove(), duration);
    }
    return toast;
  }
  
  function updateToast(toast, msg) {
    toast.innerHTML = msg;
  }
  
  // 获取用户UID
  function getUserId() {
    // 从URL中获取
    const urlMatch = location.pathname.match(/\/(\d+)\//);
    if (urlMatch) return urlMatch[1];
    
    // 从页面中获取
    const midEl = document.querySelector('.mid, .header-avatar-wrap .name');
    if (midEl && midEl.dataset && midEl.dataset.mid) return midEl.dataset.mid;
    
    // 从Cookie获取
    const cookies = document.cookie.split(';');
    for (let c of cookies) {
      c = c.trim();
      if (c.startsWith('DedeUserID=')) {
        return c.split('=')[1];
      }
    }
    
    return null;
  }
  
  // 带延迟的 fetch
  function fetchWithDelay(url, delay = REQUEST_DELAY) {
    return new Promise((resolve) => {
      setTimeout(() => {
        fetch(url, { credentials: 'include' })
          .then(r => r.json())
          .then(resolve)
          .catch(resolve);
      }, delay);
    });
  }
  
  // 获取收藏夹列表
  function getFavList(userId) {
    return fetchWithDelay(`${API_BASE}${FAV_LIST_API}${userId}`).then(data => {
      if (data.code === 0 && data.data && data.data.list) {
        return data.data.list;
      }
      return [];
    });
  }
  
  // 获取单个收藏夹的所有视频
  async function getFavVideos(mediaId, mediaCount, onProgress) {
    const allVideos = [];
    const totalPages = Math.ceil(mediaCount / PAGE_SIZE);
    
    for (let pn = 1; pn <= totalPages; pn++) {
      const url = `${API_BASE}${FAV_RESOURCE_API}?media_id=${mediaId}&pn=${pn}&ps=${PAGE_SIZE}&keyword=&order=mtime&type=0&tid=0&platform=web`;
      const data = await fetchWithDelay(url);
      
      if (data.code === 0 && data.data && data.data.medias) {
        allVideos.push(...data.data.medias);
        if (onProgress) {
          onProgress(pn, totalPages, allVideos.length, mediaCount);
        }
      } else {
        // 出错了，跳过这一页
        console.warn(`获取第${pn}页失败:`, data);
      }
    }
    
    return allVideos;
  }
  
  // 转换视频格式
  function convertVideo(v, shelfId) {
    return {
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
    };
  }
  
  function formatDuration(sec) {
    if (!sec) return '0:00';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  }
  
  // 主函数
  async function main() {
    const userId = getUserId();
    if (!userId) {
      showToast('❌ 无法获取用户ID，请确保在B站页面且已登录', 3000);
      return;
    }
    
    const toast = showToast('📚 视架导入工具<br>正在获取收藏夹列表...');
    
    try {
      // 获取收藏夹列表
      const favList = await getFavList(userId);
      if (favList.length === 0) {
        updateToast(toast, '❌ 没有找到收藏夹');
        setTimeout(() => toast.remove(), 3000);
        return;
      }
      
      updateToast(toast, `📚 找到 ${favList.length} 个收藏夹<br>开始提取视频...`);
      
      // 颜色和图标配置
      const colors = ['#4A7CFF', '#FF6B6B', '#4ECDC4', '#FFE66D', '#95E1D3',
                      '#DDA0DD', '#F4A261', '#A8E6CF', '#FFAAA5', '#7D7C7C'];
      const emojis = ['📚', '🎬', '📖', '🎓', '💻', '🎵', '🌍', '🧠', '🏥', '✨', '💪', '💼', '🎮'];
      
      const shelves = [];
      const videos = [];
      let totalVideos = 0;
      const baseTime = Date.now();
      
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
        
        updateToast(toast, `📚 正在提取 (${i + 1}/${favList.length})<br><strong>${fav.title}</strong><br>${fav.media_count} 个视频`);
        
        // 获取视频
        const favVideos = await getFavVideos(fav.id, fav.media_count, (pn, total, got, totalCount) => {
          updateToast(toast, `📚 正在提取 (${i + 1}/${favList.length})<br><strong>${fav.title}</strong><br>第 ${pn}/${total} 页 · ${got}/${totalCount} 个`);
        });
        
        // 转换并添加
        favVideos.forEach((v, idx) => {
          videos.push(convertVideo(v, shelfId));
        });
        
        totalVideos += favVideos.length;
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
      
      updateToast(toast, `✅ 提取完成！<br>${shelves.length} 个收藏夹 · ${totalVideos} 个视频<br>正在跳转到视架...`);
      
      // 保存到 localStorage（跨页面传递数据的方式）
      try {
        localStorage.setItem('shijia_import_data', JSON.stringify(exportData));
      } catch (e) {
        // localStorage 存不下的话，用 sessionStorage
        sessionStorage.setItem('shijia_import_data', JSON.stringify(exportData));
      }
      
      // 跳转到视架网站
      setTimeout(() => {
        window.open(`${SHIJIA_URL}?import=1`, '_blank');
        toast.remove();
      }, 1500);
      
    } catch (e) {
      console.error(e);
      updateToast(toast, `❌ 出错了: ${e.message}<br>请刷新页面重试`);
      setTimeout(() => toast.remove(), 5000);
    }
  }
  
  main();
  
})();

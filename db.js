// IndexedDB 数据存储层
// 封装所有数据持久化操作，替代 localStorage

(function(window) {
  'use strict';

  const DB_NAME = 'shijia_db';
  const DB_VERSION = 2; // 升级版本号以添加备份表
  const STORE_SHELVES = 'shelves';
  const STORE_VIDEOS = 'videos';
  const STORE_SETTINGS = 'settings';
  const STORE_BACKUPS = 'backups';

  let db = null;
  let initPromise = null;

  // 初始化数据库
  function initDB() {
    if (initPromise) return initPromise;

    initPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        resolve(db);
      };

      request.onupgradeneeded = (event) => {
        const database = event.target.result;

        // 书架表
        if (!database.objectStoreNames.contains(STORE_SHELVES)) {
          const shelfStore = database.createObjectStore(STORE_SHELVES, { keyPath: 'id' });
          shelfStore.createIndex('createdAt', 'createdAt', { unique: false });
        }

        // 视频表
        if (!database.objectStoreNames.contains(STORE_VIDEOS)) {
          const videoStore = database.createObjectStore(STORE_VIDEOS, { keyPath: 'id' });
          videoStore.createIndex('shelfId', 'shelfId', { unique: false });
          videoStore.createIndex('bvid', 'bvid', { unique: false });
          videoStore.createIndex('addedAt', 'addedAt', { unique: false });
        }

        // 设置表（key-value）
        if (!database.objectStoreNames.contains(STORE_SETTINGS)) {
          database.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
        }

        // 备份表（v2 新增）
        if (!database.objectStoreNames.contains(STORE_BACKUPS)) {
          const backupStore = database.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
          backupStore.createIndex('createdAt', 'createdAt', { unique: false });
          backupStore.createIndex('type', 'type', { unique: false });
        }
      };
    });

    return initPromise;
  }

  // 通用：获取一个 object store
  function getStore(storeName, mode = 'readonly') {
    return db.transaction(storeName, mode).objectStore(storeName);
  }

  // ===== 书架操作 =====

  // 获取所有书架
  function getAllShelves() {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_SHELVES);
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 保存所有书架（全量替换）
  function saveAllShelves(shelves) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_SHELVES, 'readwrite');
        const store = transaction.objectStore(STORE_SHELVES);

        // 先清空
        const clearRequest = store.clear();
        clearRequest.onsuccess = () => {
          // 再逐条添加
          let count = 0;
          shelves.forEach(shelf => {
            const req = store.put(shelf);
            req.onsuccess = () => {
              count++;
              if (count === shelves.length) resolve();
            };
            req.onerror = () => reject(req.error);
          });
          if (shelves.length === 0) resolve();
        };
        clearRequest.onerror = () => reject(clearRequest.error);
      });
    });
  }

  // ===== 视频操作 =====

  // 获取所有视频
  function getAllVideos() {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_VIDEOS);
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 按书架ID获取视频
  function getVideosByShelf(shelfId) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_VIDEOS);
        const index = store.index('shelfId');
        const request = index.getAll(shelfId);
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 保存所有视频（全量替换）
  function saveAllVideos(videos) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_VIDEOS, 'readwrite');
        const store = transaction.objectStore(STORE_VIDEOS);

        const clearRequest = store.clear();
        clearRequest.onsuccess = () => {
          let count = 0;
          videos.forEach(video => {
            const req = store.put(video);
            req.onsuccess = () => {
              count++;
              if (count === videos.length) resolve();
            };
            req.onerror = () => reject(req.error);
          });
          if (videos.length === 0) resolve();
        };
        clearRequest.onerror = () => reject(clearRequest.error);
      });
    });
  }

  // 更新单个视频
  function updateVideo(video) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_VIDEOS, 'readwrite');
        const request = store.put(video);
        request.onsuccess = () => resolve(video);
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 批量更新视频（只更新传入的字段，保留其他字段）
  function bulkUpdateVideos(videoList) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_VIDEOS, 'readwrite');
        const store = transaction.objectStore(STORE_VIDEOS);
        let completed = 0;
        let failed = 0;

        videoList.forEach(v => {
          const req = store.put(v);
          req.onsuccess = () => {
            completed++;
            if (completed + failed === videoList.length) resolve({ completed, failed });
          };
          req.onerror = () => {
            failed++;
            if (completed + failed === videoList.length) resolve({ completed, failed });
          };
        });

        if (videoList.length === 0) resolve({ completed: 0, failed: 0 });
      });
    });
  }

  // ===== 设置操作 =====

  function getSetting(key) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_SETTINGS);
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result ? request.result.value : undefined);
        request.onerror = () => reject(request.error);
      });
    });
  }

  function setSetting(key, value) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_SETTINGS, 'readwrite');
        const request = store.put({ key, value });
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    });
  }

  // ===== 完整数据操作 =====

  // 获取完整数据（书架+视频+版本）
  function getAllData() {
    return Promise.all([getAllShelves(), getAllVideos()]).then(([shelves, videos]) => {
      return { shelves, videos };
    });
  }

  // 保存完整数据（全量替换）
  function saveAllData(data) {
    return Promise.all([
      saveAllShelves(data.shelves || []),
      saveAllVideos(data.videos || [])
    ]);
  }

  // 清空所有数据
  function clearAllData() {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_SHELVES, STORE_VIDEOS, STORE_SETTINGS], 'readwrite');
        transaction.objectStore(STORE_SHELVES).clear();
        transaction.objectStore(STORE_VIDEOS).clear();
        transaction.objectStore(STORE_SETTINGS).clear();
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
    });
  }

  // 从 localStorage 迁移数据（兼容旧版本）
  function migrateFromLocalStorage(storageKey) {
    return new Promise((resolve) => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (!saved) {
          resolve({ migrated: false, reason: 'no_local_data' });
          return;
        }

        const data = JSON.parse(saved);
        if (!data.shelves && !data.videos) {
          resolve({ migrated: false, reason: 'invalid_format' });
          return;
        }

        saveAllData(data).then(() => {
          // 迁移成功后不删除 localStorage 数据，留作备份
          resolve({ migrated: true, shelves: data.shelves?.length || 0, videos: data.videos?.length || 0 });
        }).catch(() => {
          resolve({ migrated: false, reason: 'save_error' });
        });
      } catch (e) {
        resolve({ migrated: false, reason: e.message });
      }
    });
  }

  // 导出到对象（和 localStorage 格式兼容，方便导入导出）
  function exportData() {
    return getAllData().then(data => {
      return {
        version: 'v2',
        ...data
      };
    });
  }

  // 导出为 JSON 字符串
  function exportJSON() {
    return exportData().then(data => JSON.stringify(data, null, 2));
  }

  // 从 JSON 字符串导入（全量替换）
  function importJSON(jsonStr) {
    const data = JSON.parse(jsonStr);
    return saveAllData(data);
  }

  // ===== 备份操作 =====

  // 创建备份
  function createBackup(name, type = 'manual') {
    return getAllData().then(data => {
      const backup = {
        id: 'bak_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
        name: name || `备份 ${new Date().toLocaleString('zh-CN')}`,
        type: type, // manual / auto
        createdAt: Date.now(),
        shelvesCount: data.shelves?.length || 0,
        videosCount: data.videos?.length || 0,
        data: data, // 完整数据
      };

      return initDB().then(() => {
        return new Promise((resolve, reject) => {
          const store = getStore(STORE_BACKUPS, 'readwrite');
          const request = store.add(backup);
          request.onsuccess = () => resolve(backup);
          request.onerror = () => reject(request.error);
        });
      });
    });
  }

  // 获取所有备份（按时间倒序）
  function getAllBackups() {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_BACKUPS);
        const index = store.index('createdAt');
        const request = index.openCursor(null, 'prev'); // 倒序
        const backups = [];
        
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            backups.push(cursor.value);
            cursor.continue();
          } else {
            resolve(backups);
          }
        };
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 获取单个备份
  function getBackup(id) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_BACKUPS);
        const request = store.get(id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 恢复备份
  function restoreBackup(id) {
    return getBackup(id).then(backup => {
      if (!backup) throw new Error('备份不存在');
      return saveAllData(backup.data).then(() => backup);
    });
  }

  // 删除备份
  function deleteBackup(id) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_BACKUPS, 'readwrite');
        const request = store.delete(id);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 清理旧的自动备份（保留最近N个）
  function cleanupAutoBackups(keepCount = 10) {
    return initDB().then(() => {
      return new Promise((resolve, reject) => {
        const store = getStore(STORE_BACKUPS, 'readwrite');
        const index = store.index('type');
        const request = index.getAll('auto');
        
        request.onsuccess = () => {
          const autoBackups = request.result || [];
          // 按时间倒序排序
          autoBackups.sort((a, b) => b.createdAt - a.createdAt);
          
          // 删除超出保留数量的
          const toDelete = autoBackups.slice(keepCount);
          let deleted = 0;
          
          if (toDelete.length === 0) {
            resolve({ deleted: 0, total: autoBackups.length });
            return;
          }
          
          toDelete.forEach(bak => {
            const delReq = store.delete(bak.id);
            delReq.onsuccess = () => {
              deleted++;
              if (deleted === toDelete.length) {
                resolve({ deleted, total: autoBackups.length });
              }
            };
            delReq.onerror = () => {
              deleted++;
              if (deleted === toDelete.length) {
                resolve({ deleted, total: autoBackups.length });
              }
            };
          });
        };
        request.onerror = () => reject(request.error);
      });
    });
  }

  // 导出备份为文件
  function exportBackupFile(id) {
    return getBackup(id).then(backup => {
      if (!backup) throw new Error('备份不存在');
      const content = JSON.stringify(backup, null, 2);
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shijia-backup-${backup.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return backup;
    });
  }

  // 从文件导入备份
  function importBackupFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const backup = JSON.parse(e.target.result);
          if (!backup.id || !backup.data) {
            reject(new Error('备份文件格式不正确'));
            return;
          }
          // 保存到备份库
          initDB().then(() => {
            const store = getStore(STORE_BACKUPS, 'readwrite');
            // 生成新ID避免冲突
            backup.id = 'bak_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
            backup.imported = true;
            const request = store.add(backup);
            request.onsuccess = () => resolve(backup);
            request.onerror = () => reject(request.error);
          });
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsText(file);
    });
  }

  // 暴露到全局
  window.SJDB = {
    initDB,
    getAllShelves,
    saveAllShelves,
    getAllVideos,
    getVideosByShelf,
    saveAllVideos,
    updateVideo,
    bulkUpdateVideos,
    getSetting,
    setSetting,
    getAllData,
    saveAllData,
    clearAllData,
    migrateFromLocalStorage,
    exportData,
    exportJSON,
    importJSON,
    // 备份
    createBackup,
    getAllBackups,
    getBackup,
    restoreBackup,
    deleteBackup,
    cleanupAutoBackups,
    exportBackupFile,
    importBackupFile,
  };

})(window);

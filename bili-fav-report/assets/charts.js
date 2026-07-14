// 图表脚本
(function() {
  var style = getComputedStyle(document.documentElement);
  var accent = style.getPropertyValue('--accent').trim() || '#4A7CFF';
  var accent2 = style.getPropertyValue('--accent2').trim() || '#FF6B6B';
  var ink = style.getPropertyValue('--ink').trim() || '#1a1a2e';
  var muted = style.getPropertyValue('--muted').trim() || '#6b7280';
  var rule = style.getPropertyValue('--rule').trim() || '#e5e7eb';
  var bg2 = style.getPropertyValue('--bg2').trim() || '#ffffff';
  var success = '#10b981';
  var warning = '#f59e0b';

  // 如果变量为空，给默认值
  if (!accent) accent = '#4A7CFF';
  if (!accent2) accent2 = '#FF6B6B';
  if (!ink) ink = '#1a1a2e';
  if (!muted) muted = '#6b7280';

  // --- Chart: 收藏夹视频分布 ---
  var chart1Dom = document.getElementById('chart-shelves');
  if (chart1Dom) {
    var chart1 = echarts.init(chart1Dom, null, { renderer: 'svg' });
    chart1.setOption({
      animation: false,
      tooltip: {
        trigger: 'item',
        appendToBody: true,
        formatter: '{b}: {c} 个视频 ({d}%)'
      },
      legend: {
        type: 'scroll',
        orient: 'vertical',
        right: 10,
        top: 20,
        bottom: 20,
        textStyle: { color: muted, fontSize: 12 },
        itemWidth: 12,
        itemHeight: 12
      },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        center: ['35%', '50%'],
        avoidLabelOverlap: true,
        itemStyle: {
          borderRadius: 4,
          borderColor: bg2,
          borderWidth: 2
        },
        label: { show: false },
        emphasis: {
          label: {
            show: true,
            fontSize: 14,
            fontWeight: 'bold',
            color: ink
          }
        },
        labelLine: { show: false },
        data: [
          { value: 3942, name: '默认收藏夹', itemStyle: { color: accent } },
          { value: 93, name: '编程', itemStyle: { color: accent2 } },
          { value: 61, name: '英语', itemStyle: { color: '#4ECDC4' } },
          { value: 53, name: '语言形体表达人格', itemStyle: { color: '#FFE66D' } },
          { value: 36, name: '英语读音', itemStyle: { color: '#95E1D3' } },
          { value: 30, name: '学习经验', itemStyle: { color: '#DDA0DD' } },
          { value: 27, name: '生活', itemStyle: { color: '#F4A261' } },
          { value: 22, name: '数学', itemStyle: { color: '#A8E6CF' } },
          { value: 18, name: '健身饮食', itemStyle: { color: '#FFAAA5' } },
          { value: 15, name: '音乐', itemStyle: { color: '#7D7C7C' } },
          { value: 14, name: '工作', itemStyle: { color: '#88D8B0' } },
          { value: 11, name: '王者荣耀操作设置', itemStyle: { color: '#FFEAA7' } },
          { value: 4, name: '新奇', itemStyle: { color: '#D6A2E8' } },
          { value: 3, name: '医学', itemStyle: { color: '#FD79A8' } },
          { value: 3, name: '高中数学', itemStyle: { color: '#74B9FF' } },
          { value: 2, name: 'ai', itemStyle: { color: '#55EFC4' } },
          { value: 1, name: '视频剪辑等', itemStyle: { color: '#E17055' } },
          { value: 1, name: 'openclaw', itemStyle: { color: '#00B894' } }
        ]
      }]
    });
    window.addEventListener('resize', function() { chart1.resize(); });
  }

  // --- Chart: 问题类型分布 ---
  var chart2Dom = document.getElementById('chart-issues');
  if (chart2Dom) {
    var chart2 = echarts.init(chart2Dom, null, { renderer: 'svg' });
    chart2.setOption({
      animation: false,
      tooltip: {
        trigger: 'axis',
        appendToBody: true,
        axisPointer: { type: 'shadow' }
      },
      grid: {
        left: '3%',
        right: '4%',
        bottom: '3%',
        containLabel: true
      },
      xAxis: {
        type: 'category',
        data: ['风控拦截', '上下文超限', '数据传输', '页面导航', '特殊字符', '图片防盗链'],
        axisLabel: {
          color: muted,
          fontSize: 11,
          interval: 0,
          rotate: 0
        },
        axisLine: { lineStyle: { color: rule } }
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: muted },
        splitLine: { lineStyle: { color: rule } }
      },
      series: [{
        type: 'bar',
        barWidth: '50%',
        data: [
          { value: 3, itemStyle: { color: accent2 } },
          { value: 2, itemStyle: { color: warning } },
          { value: 2, itemStyle: { color: warning } },
          { value: 1, itemStyle: { color: success } },
          { value: 1, itemStyle: { color: success } },
          { value: 1, itemStyle: { color: success } }
        ],
        itemStyle: {
          borderRadius: [4, 4, 0, 0]
        },
        label: {
          show: true,
          position: 'top',
          color: ink,
          fontSize: 12,
          fontWeight: 600,
          formatter: function(p) {
            var labels = ['高', '中', '中', '低', '低', '低'];
            return p.value + '次\n(' + labels[p.dataIndex] + ')';
          }
        }
      }]
    });
    window.addEventListener('resize', function() { chart2.resize(); });
  }

  // --- Chart: 产品功能优先级矩阵 ---
  var chart3Dom = document.getElementById('chart-priority');
  if (chart3Dom) {
    var chart3 = echarts.init(chart3Dom, null, { renderer: 'svg' });
    chart3.setOption({
      animation: false,
      tooltip: {
        appendToBody: true,
        formatter: function(params) {
          return params.data[3] + '<br/>价值: ' + params.data[0] + '<br/>成本: ' + params.data[1];
        }
      },
      grid: {
        left: '8%',
        right: '8%',
        bottom: '12%',
        top: '8%'
      },
      xAxis: {
        name: '实现成本 →',
        nameTextStyle: { color: muted, fontSize: 12 },
        min: 0,
        max: 10,
        splitLine: { lineStyle: { color: rule, type: 'dashed' } },
        axisLabel: { show: false },
        axisLine: { lineStyle: { color: rule } }
      },
      yAxis: {
        name: '用户价值 ↑',
        nameTextStyle: { color: muted, fontSize: 12 },
        min: 0,
        max: 10,
        splitLine: { lineStyle: { color: rule, type: 'dashed' } },
        axisLabel: { show: false },
        axisLine: { lineStyle: { color: rule } }
      },
      series: [{
        type: 'scatter',
        symbolSize: function(data) {
          return data[2] * 3 + 10;
        },
        data: [
          // [价值, 成本, 重要性系数, 名称]
          [9, 2, 8, 'IndexedDB存储'],
          [8, 2, 7, 'Bookmarklet导入'],
          [9, 3, 8, '移动端适配'],
          [7, 3, 6, '增量同步'],
          [9, 5, 9, '浏览器扩展'],
          [8, 6, 7, '云端同步'],
          [7, 4, 6, '标签系统'],
          [6, 3, 5, '高级搜索'],
          [8, 7, 8, '双向同步'],
          [7, 6, 6, '时间戳笔记'],
          [6, 5, 5, '分享书架'],
          [5, 3, 4, '观看统计'],
          [6, 8, 6, '社区发现'],
          [5, 7, 5, '更新提醒'],
          [4, 4, 4, '学习打卡']
        ],
        itemStyle: {
          color: function(params) {
            var val = params.data[0];
            var cost = params.data[1];
            var ratio = val / cost;
            if (ratio >= 2) return accent;
            if (ratio >= 1) return warning;
            return accent2;
          },
          opacity: 0.75,
          borderColor: bg2,
          borderWidth: 2
        },
        label: {
          show: true,
          formatter: function(params) { return params.data[3]; },
          position: 'top',
          fontSize: 10,
          color: ink,
          fontWeight: 500
        }
      }],
      markLine: {
        silent: true,
        symbol: 'none',
        lineStyle: {
          color: rule,
          type: 'dashed'
        },
        data: [
          { xAxis: 5 },
          { yAxis: 5 }
        ]
      }
    });
    window.addEventListener('resize', function() { chart3.resize(); });
  }
})();

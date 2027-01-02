import { pets, type Pet } from "../animation/animations.ts";
import { species } from "../companion/growth.ts";
import { pageKeys, type PageKey } from "./shortcuts.ts";

export function isQuickJumpShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
}) {
  const { key, metaKey, ctrlKey, altKey, shiftKey, isComposing } = event;
  return (metaKey || ctrlKey) && !altKey && !shiftKey && !isComposing && key.toLowerCase() === "k";
}

export const pageTitles: Record<PageKey, string> = {
  shirt: "外观装扮",
  paw: "互动行为",
  chat: "对话与 AI",
  sound: "语音设置",
  memory: "记忆管理",
  water: "喝水提醒",
  chip: "硬件连接",
  gear: "通用设置",
  user: "个人资料",
};

const pageKeywords: Record<PageKey, string> = {
  shirt: "宠物 皮肤 小屋 主题色 透明度 动作 点播 姿态 随机 appearance outfit room theme pose animation",
  paw: "陪伴 动作 抚摸 心情 切宠 behavior interaction companion mood switch",
  chat: "聊天 人工智能 连接 chat ai connection",
  sound: "声音 音量 语音合成 sound voice audio volume tts",
  memory: "记忆库 记忆宫殿 memory memories",
  water: "补水 饮水 water hydration reminder",
  chip: "设备 串口 硬件 hardware serial device stc-b",
  gear: "偏好 快捷键 版本 general settings preferences shortcuts",
  user: "用户 昵称 头像 profile account nickname avatar",
};

function entry(page: PageKey, title: string, keywords: string, primary = false) {
  return { page, title, keywords, primary, section: pageTitles[page], shortcut: pageKeys.indexOf(page) + 1 };
}

export const quickJumpEntries = [
  ...pageKeys.map((page) => entry(page, pageTitles[page], pageKeywords[page], true)),
  entry("shirt", "一键温馨布置", "小屋 装饰 家具 布局 cozy room decor layout"),
  entry("shirt", "暖星账本与商店", "小屋 余额 收支 兑换 商城 复制 明细 star ledger shop store copy summary"),
  entry("shirt", "保存小屋合影", "拍照 照片 导出 截图 room snapshot photo png"),
  entry("paw", "成长手账与明信片", "日记 纪念物 相册 growth journal diary postcard 小签 运势 签文 复制 寄语 换一句 fortune slip copy quote"),
  entry("paw", "专注陪伴与近 7 天节奏", "番茄钟 计时 统计 近7天 专注节奏 周报 复制 focus timer pomodoro week report copy"),
  entry("paw", "今日三件小事", "任务 清单 待办 复制 today tasks todo checklist copy 灵感 模板 撤销 starter template undo"),
  entry("chat", "云端测试与脱敏诊断", "连接 模型 本地 密钥 风格 放弃 草稿 cloud test diagnostics model api ollama deepseek style discard"),
  entry("sound", "一键声音情景", "静音 免打扰 音效 环境音 声景 专注 音色 语速 音调 试听 sound presets mute ambient tts sfx pitch rate voice preview"),
  entry("memory", "记忆排序与快捷模板", "记忆库 重要性 重要度 核心 分类 分布 复制 分类统计 memory sort templates distribution copy core important"),
  entry("water", "7 天喝水洞察与伸懒腰", "喝水 7天 补水 拉伸 统计 water hydration week insights stretch 情景 节律 护眼 办公 免扰 周报 复制 presets rhythm care work quiet report copy"),
  entry("chip", "传感器舒适度预览", "温度 湿度 温湿度 stc-b sensor comfort temperature humidity 总评 复制 读数 summary copy snapshot"),
  entry("gear", "数据备份与自动昼夜", "导出 导入 恢复 差异 对比 预览 深色模式 夜间 白天 backup restore json diff compare auto day night"),
  entry("user", "五宠全家福护照与生日", "家庭 合照 纪念日 family portrait passport birthday 纪念物 图鉴 收集 keepsake album collection 纪念物图鉴 里程碑 倒计时 徽章 复制 档案 milestone countdown badge copy summary"),
];

export type QuickJumpPageItem = ReturnType<typeof entry>;

export type QuickJumpAction =
  | {
      action: "toggle-night";
      icon: "sun" | "moon";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "toggle-auto-daylight";
      icon: "sun" | "moon";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "toggle-indoors";
      icon: "home";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "toggle-mute";
      icon: "sound";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "log-drink";
      icon: "water";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "log-stretch";
      icon: "water";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "toggle-focus";
      icon: "paw";
      title: string;
      section: string;
      keywords: string;
    }
  | {
      action: "switch-pet";
      pet: Pet;
      icon: "paw";
      title: string;
      section: string;
      keywords: string;
    };

export type QuickJumpResult = QuickJumpPageItem | QuickJumpAction;

export type QuickJumpContext = {
  cupsToday: number;
  dailyGoal: number;
  stretchToday?: number;
  autoDayNight?: boolean;
  canFocus: boolean;
  focusing: boolean;
  focusMinutes: number;
};

const petSwitchKeywords: Record<Pet, string> = {
  puppy: "小边牧 边牧 小狗 切宠 切换伙伴 puppy dog collie",
  cat: "橘子猫 橘猫 小猫 切宠 切换伙伴 cat orange",
  bunny: "雪团兔 白兔 小兔 切宠 切换伙伴 bunny rabbit",
  panda: "小熊猫 熊猫 切宠 切换伙伴 panda",
  chick: "小黄鸡 黄鸡 小鸡 切宠 切换伙伴 chick",
};

export function quickJumpActions(night: boolean): QuickJumpAction[] {
  return [
    {
      action: "toggle-night",
      icon: night ? "sun" : "moon",
      title: night ? "切换到浅色模式" : "切换到深色模式",
      section: "快捷操作",
      keywords: "深色 浅色 夜间 白天 暗黑 亮色 主题 切换 dark light night day theme toggle",
    },
  ];
}

export function quickJumpSceneAction(indoors: boolean): QuickJumpAction {
  return {
    action: "toggle-indoors",
    icon: "home",
    title: indoors ? "切换到樱花草地" : "切换到室内场景",
    section: "快捷操作",
    keywords: "草地 樱花 场景 室内 室外 户外 meadow outdoors indoors scene",
  };
}

export function quickJumpMuteAction(muted: boolean): QuickJumpAction {
  return {
    action: "toggle-mute",
    icon: "sound",
    title: muted ? "恢复轻柔音效" : "一键全部静音",
    section: "快捷操作",
    keywords: "静音 全部静音 取消静音 免打扰 恢复音效 消音 mute unmute silent quiet",
  };
}

export function quickJumpDrinkAction(cupsToday: number, dailyGoal: number): QuickJumpAction {
  return {
    action: "log-drink",
    icon: "water",
    title: `记一杯喝水（今日 ${Math.max(0, Math.floor(cupsToday))}/${Math.max(1, Math.floor(dailyGoal))}）`,
    section: "快捷操作",
    keywords: "记一杯 喝了一杯 补水打卡 饮水打卡 log drink cup",
  };
}

export function quickJumpStretchAction(stretchToday: number): QuickJumpAction {
  const count = Number.isFinite(stretchToday) ? Math.max(0, Math.floor(stretchToday)) : 0;
  return {
    action: "log-stretch",
    icon: "water",
    title: `记一次舒展（今日 ${count} 次）`,
    section: "快捷操作",
    keywords: "记一次舒展 伸个懒腰 久坐舒展 拉伸打卡 log stretch break",
  };
}

export function quickJumpAutoDaylightAction(autoDayNight: boolean): QuickJumpAction {
  return {
    action: "toggle-auto-daylight",
    icon: autoDayNight ? "moon" : "sun",
    title: autoDayNight ? "暂停按时间自动昼夜" : "开启按时间自动昼夜",
    section: "快捷操作",
    keywords: "自动昼夜 按时间昼夜 昼夜自动切换 开启自动昼夜 暂停自动昼夜 auto daylight schedule",
  };
}

export function quickJumpFocusAction(focusing: boolean, minutes: number): QuickJumpAction {
  return {
    action: "toggle-focus",
    icon: "paw",
    title: focusing ? "结束当前专注" : `开始 ${minutes} 分钟专注`,
    section: "快捷操作",
    keywords: "开始专注 结束专注 专注计时 番茄钟计时 start focus stop focus pomodoro",
  };
}

export function quickJumpPetActions(currentPet?: string): QuickJumpAction[] {
  return pets
    .filter((pet) => pet !== currentPet)
    .map((pet) => ({
      action: "switch-pet" as const,
      pet,
      icon: "paw" as const,
      title: "切换到" + species[pet],
      section: "切换伙伴",
      keywords: petSwitchKeywords[pet],
    }));
}

export function searchQuickJump(query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return quickJumpEntries.filter((item) => item.primary);

  const words = text.split(/\s+/);
  const matches = quickJumpEntries.flatMap((item) => {
    const title = item.title.toLowerCase();
    const fields = [title, item.section.toLowerCase(), item.keywords];
    if (!words.every((word) => fields.some((field) => field.includes(word)))) return [];
    const score = words.reduce((sum, word) =>
      sum + (title.startsWith(word) ? 2 : title.includes(word) ? 1 : 0), 0);
    return [{ item, score }];
  });
  return matches.sort((a, b) => b.score - a.score).map(({ item }) => item);
}

export function searchQuickJumpItems(
  query: string,
  night: boolean,
  currentPet?: string,
  indoors?: boolean,
  muted?: boolean,
  quick?: QuickJumpContext,
): QuickJumpResult[] {
  const text = query.trim().toLowerCase();
  if (!text) return quickJumpEntries.filter((item) => item.primary);

  const words = text.split(/\s+/);
  const pool: QuickJumpResult[] = [
    ...quickJumpActions(night),
    ...(typeof indoors === "boolean" ? [quickJumpSceneAction(indoors)] : []),
    ...(typeof muted === "boolean" ? [quickJumpMuteAction(muted)] : []),
    ...(quick ? [quickJumpDrinkAction(quick.cupsToday, quick.dailyGoal), quickJumpStretchAction(quick.stretchToday ?? 0)] : []),
    ...(typeof quick?.autoDayNight === "boolean" ? [quickJumpAutoDaylightAction(quick.autoDayNight)] : []),
    ...(quick?.canFocus ? [quickJumpFocusAction(quick.focusing, quick.focusMinutes)] : []),
    ...quickJumpPetActions(currentPet),
    ...quickJumpEntries,
  ];
  const matches = pool.flatMap((item) => {
    const title = item.title.toLowerCase();
    const fields = [title, item.section.toLowerCase(), item.keywords];
    if (!words.every((word) => fields.some((field) => field.includes(word)))) return [];
    const score = words.reduce((sum, word) =>
      sum + (title.startsWith(word) ? 2 : title.includes(word) ? 1 : 0), 0);
    return [{ item, score }];
  });
  return matches.sort((a, b) => b.score - a.score).map(({ item }) => item);
}

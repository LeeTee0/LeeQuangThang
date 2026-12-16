const EXPIRE_SEC = 4092599349; // 2099-12-31 (10 chữ số - giây)

const VIP_TRUE  = [
  'is_vip', 'is_svip', 'is_pro', 'is_premium',
  'has_purchased', 'subscribed', 'is_subscribed',
  'is_valid', 'auto_renew', 'is_auto_renew', 'is_vip_user'
];
const VIP_FALSE = ['in_trial', 'is_trial', 'is_expired', 'expired'];
const VIP_NUM   = {
  vip_type: 1,
  vip_status: 1,
  subscription_status: 1,
  subscribe_status: 1,
  sub_status: 1,
  vip_level: 1
};
const TIME_KEYS = [
  'end_time', 'expire_time', 'expired_time',
  'sub_expire_time', 'expires_at', 'expire_at', 'valid_until'
];

// Nhánh 1: Chỉ dùng cho API tài khoản / gói cước
function looksLikeVipObject(o) {
  return Object.keys(o).some(
    k => VIP_TRUE.includes(k) || TIME_KEYS.includes(k) || (k in VIP_NUM)
  );
}

function patchVip(o) {
  VIP_TRUE.forEach(k => {
    if (k in o && typeof o[k] === 'boolean') o[k] = true;
  });
  VIP_FALSE.forEach(k => {
    if (k in o && typeof o[k] === 'boolean') o[k] = false;
  });
  Object.keys(VIP_NUM).forEach(k => {
    if (k in o && typeof o[k] === 'number') o[k] = VIP_NUM[k];
  });
  TIME_KEYS.forEach(k => {
    if (k in o) {
      const oldVal = Number(o[k]);
      if (!Number.isNaN(oldVal)) {
        // Nếu giá trị cũ là mili-giây (13 chữ số) thì nhân 1000
        const nextVal = oldVal > 1e12 ? EXPIRE_SEC * 1000 : EXPIRE_SEC;
        o[k] = typeof o[k] === 'string' ? String(nextVal) : nextVal;
      }
    }
  });
}

// Nhánh 2: Chỉ dùng cho API danh sách hiệu ứng / bộ lọc / mẫu
function unlockEffects(o) {
  if ('is_vip' in o && typeof o.is_vip === 'boolean') o.is_vip = false;
  if ('need_vip' in o && typeof o.need_vip === 'boolean') o.need_vip = false;
  if ('is_pro' in o && typeof o.is_pro === 'boolean') o.is_pro = false;
  if ('is_premium' in o && typeof o.is_premium === 'boolean') o.is_premium = false;
  if ('vip_type' in o && typeof o.vip_type === 'number') o.vip_type = 0;
  if ('pay_type' in o && typeof o.pay_type === 'number') o.pay_type = 0;
  if ('price' in o && typeof o.price === 'number') o.price = 0;

  // Xử lý chuỗi JSON lồng trong trường extra của ByteDance
  if (typeof o.extra === 'string' && /vip|pro|pay_type/i.test(o.extra)) {
    o.extra = o.extra
      .replace(/"(is_vip|need_vip|is_pro|is_premium)"\s*:\s*true/g, '"$1":false')
      .replace(/"(vip_type|pay_type)"\s*:\s*\d+/g, '"$1":0');
  }
}

function walk(node, mode, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 12) return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) walk(node[i], mode, depth + 1);
    return;
  }

  if (mode === 'vip') {
    if (looksLikeVipObject(node)) patchVip(node);
  } else {
    unlockEffects(node);
  }

  for (const k in node) {
    if (node[k] && typeof node[k] === 'object') {
      walk(node[k], mode, depth + 1);
    }
  }
}

// Điểm chạy chính (chỉ chạy ở giai đoạn http-response)
const url = ($request && $request.url) ? $request.url.toLowerCase() : '';
const body = ($response && $response.body) ? $response.body : '';

if (!body) {
  $done({});
} else {
  try {
    const obj = JSON.parse(body);
    const isVipApi = /commerce|subscription|vip|purchase|pay|benefit/.test(url);
    walk(obj, isVipApi ? 'vip' : 'effect');
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
}

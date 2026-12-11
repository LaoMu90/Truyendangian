export async function fetchJsonSafe<T = any>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  const trimmed = text.trim();

  if (trimmed.startsWith('<')) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `Máy chủ tạm thời quá tải hoặc phản hồi chậm (${res.status}). Vui lòng thử lại sau vài giây.`
      );
    }
    throw new Error(
      `Máy chủ vừa khởi động lại hoặc trả về trang HTML (${res.status}). Vui lòng thử lại.`
    );
  }

  let data: any;
  try {
    data = trimmed ? JSON.parse(trimmed) : {};
  } catch {
    throw new Error(`Dữ liệu phản hồi không hợp lệ (${res.status}). Vui lòng thử lại.`);
  }

  if (!res.ok) {
    throw new Error(data?.error || `Lỗi máy chủ (${res.status}).`);
  }

  return data as T;
}

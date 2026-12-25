// 입력칸 아래의 오류 문구. 빈 문구면 숨긴다.
export function showError(field, box, message) {
  box.textContent = message;
  box.hidden = !message;
  field.setAttribute('aria-invalid', String(Boolean(message)));
}

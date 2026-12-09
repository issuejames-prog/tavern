import { useEffect, useState } from 'react';
import { useRenameChat } from '../../api/queries';
import { t } from '../../i18n/zh-TW';
import { Modal } from '../common/Modal';
import { Button, ErrorNote, Field } from '../common/ui';

export function RenameDialog({ chatId, title, open, onClose }: { chatId: number; title: string; open: boolean; onClose: () => void }) {
  const rename = useRenameChat(chatId);
  const [value, setValue] = useState(title);
  useEffect(() => {
    if (open) {
      setValue(title);
      rename.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const submit = () => rename.mutate(value, { onSuccess: onClose });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.chat.menu.rename}
      width={460}
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>{t.common.cancel}</Button>
          <Button variant="primary" onClick={submit} disabled={!value.trim() || rename.isPending}>{t.common.save}</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t.chat.menu.renameTitle} value={value} onChange={setValue} autoFocus />
      </form>
      {rename.error && <div className="mt-3"><ErrorNote message={rename.error.message} /></div>}
    </Modal>
  );
}

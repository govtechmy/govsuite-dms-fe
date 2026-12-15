import { Button } from '@govtechmy/myds-react/button'
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@govtechmy/myds-react/dialog'
import { WarningIcon } from '@govtechmy/myds-react/icon'
import { useNavigate } from 'react-router-dom'

interface DialogReplaceDocumentProps {
  replaceUrl: string
}

export default function DialogReplaceDocument(props: DialogReplaceDocumentProps) {
  const navigate = useNavigate()

  const handleConfirm = () => {
    navigate(props.replaceUrl)
  }

  return (
    <Dialog>
      <DialogTrigger>
        <Button variant="default-outline" size="small" className="gap-1.5">
          Ganti Dokumen
        </Button>
      </DialogTrigger>
      <DialogBody className="w-full max-w-[calc(100dvw-36px)] sm:max-w-[400px] [&>button]:p-2 [&>button_svg]:size-4">
        <DialogContent className="py-6">
          <WarningIcon className="text-txt-danger size-[42px]" />
          <DialogTitle className="pt-[16px]">Ganti Dokumen?</DialogTitle>
          <DialogDescription>Adakah anda pasti untuk meneruskan tindakan ini?</DialogDescription>
          <div className="flex gap-2 pt-6">
            <DialogClose className="flex-1">
              <Button
                size="large"
                variant="default-outline"
                className="w-full items-center justify-center"
              >
                Batal
              </Button>
            </DialogClose>
            <Button
              size="large"
              variant="primary-fill"
              className="w-full flex-1 items-center justify-center"
              onClick={handleConfirm}
            >
              Ya
            </Button>
          </div>
        </DialogContent>
      </DialogBody>
    </Dialog>
  )
}

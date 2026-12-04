import Modal from "./ui/Modal";
import LayoutEditor from "./LayoutEditor";

export default function CustomizeDashboard({ layout, onClose }) {
  return (
    <Modal title="Customize dashboard" onClose={onClose}
           footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <p className="muted">Choose what appears on your Overview and in what order. Changes apply right away and are saved on this device.</p>
      <LayoutEditor layout={layout} />
    </Modal>
  );
}

import { Button, Card, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

export default function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Card>
      <Result
        status="404"
        title="Screen not found"
        subTitle="This page does not exist or your role does not have access to it."
        extra={
          <Button type="primary" onClick={() => navigate('/dashboard')}>
            Back to dashboard
          </Button>
        }
      />
    </Card>
  );
}

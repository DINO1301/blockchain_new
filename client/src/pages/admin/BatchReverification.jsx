import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, FileCheck2, Loader2, Package, Search, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabase';

const statusLabels = {
  pending: 'Chờ xét duyệt',
  approved: 'Đã kiểm duyệt lại',
  rejected: 'Cần chỉnh sửa'
};

const formatDate = (value) => {
  if (!value) return '—';
  return new Date(value).toLocaleString('vi-VN');
};

const BatchReverification = () => {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('pending');
  const [expandedId, setExpandedId] = useState(null);
  const [rejectingRequest, setRejectingRequest] = useState(null);
  const [rejectionNote, setRejectionNote] = useState('');
  const [savingId, setSavingId] = useState(null);

  const fetchRequests = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('batch_reverification_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (error) {
      console.error('Lỗi tải yêu cầu kiểm tra lại:', error);
      setLoadError(error.message || 'Không tải được danh sách yêu cầu.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const visibleRequests = useMemo(() => requests.filter((request) => {
    const matchesStatus = filterStatus === 'all' || request.status === filterStatus;
    const search = searchTerm.trim().toLowerCase();
    const matchesSearch = !search ||
      request.batch_code?.toLowerCase().includes(search) ||
      request.requester_name?.toLowerCase().includes(search) ||
      request.batch_snapshot?.batch?.name?.toLowerCase().includes(search);
    return matchesStatus && matchesSearch;
  }), [requests, filterStatus, searchTerm]);

  const handleApprove = async (request) => {
    if (!window.confirm(`Xác nhận đã kiểm tra và duyệt lại lô #${request.batch_code}?`)) return;
    await saveDecision(request, 'approved', null);
  };

  const saveDecision = async (request, status, note) => {
    setSavingId(request.id);
    try {
      const { data, error } = await supabase
        .from('batch_reverification_requests')
        .update({
          status,
          rejection_note: note,
          reviewed_by: user?.id,
          reviewed_at: new Date().toISOString()
        })
        .eq('id', request.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error('Yêu cầu này đã được xử lý trước đó. Hãy tải lại danh sách.');

      setRejectingRequest(null);
      setRejectionNote('');
      await fetchRequests();
    } catch (error) {
      console.error('Lỗi cập nhật yêu cầu:', error);
      window.alert(`Không thể cập nhật yêu cầu: ${error.message}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleReject = async () => {
    if (!rejectingRequest || !rejectionNote.trim()) return;
    await saveDecision(rejectingRequest, 'rejected', rejectionNote.trim());
  };

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-100 p-3 text-blue-700"><FileCheck2 size={28} /></div>
          <div>
            <h1 className="text-2xl font-black text-gray-900">Kiểm tra lại thông tin lô</h1>
            <p className="text-sm text-gray-500">Xem snapshot người dùng gửi, sau đó duyệt hoặc ghi rõ nội dung cần chỉnh sửa.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchRequests}
          className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50"
        >
          Tải lại danh sách
        </button>
      </div>

      <div className="mb-6 flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Tìm theo mã lô, tên thuốc hoặc người gửi"
            className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-4 outline-none focus:border-blue-400"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(event) => setFilterStatus(event.target.value)}
          className="rounded-xl border border-gray-200 px-4 py-3 font-semibold text-gray-700 outline-none focus:border-blue-400"
        >
          <option value="pending">Đang chờ</option>
          <option value="all">Tất cả trạng thái</option>
          <option value="approved">Đã kiểm duyệt lại</option>
          <option value="rejected">Cần chỉnh sửa</option>
        </select>
      </div>

      {loading ? (
        <div className="py-20 text-center text-blue-600">
          <Loader2 className="mx-auto animate-spin" size={36} />
          <p className="mt-3 font-semibold text-gray-500">Đang tải yêu cầu...</p>
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm font-medium text-red-700">
          Không tải được yêu cầu kiểm tra lại: {loadError}. Hãy kiểm tra migration Supabase và quyền truy cập.
        </div>
      ) : visibleRequests.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-white p-16 text-center">
          <Package className="mx-auto mb-3 text-gray-300" size={42} />
          <p className="font-bold text-gray-700">Không có yêu cầu phù hợp</p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRequests.map((request) => {
            const snapshot = request.batch_snapshot || {};
            const batch = snapshot.batch || {};
            const isExpanded = expandedId === request.id;
            const isPending = request.status === 'pending';

            return (
              <article key={request.id} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
                <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-black ${
                      request.status === 'approved' ? 'bg-emerald-100 text-emerald-800' :
                      request.status === 'rejected' ? 'bg-red-100 text-red-800' :
                      'bg-amber-100 text-amber-800'
                    }`}>
                      {request.status === 'approved' ? <ShieldCheck size={16} /> :
                        request.status === 'rejected' ? <XCircle size={16} /> : <Clock size={16} />}
                      {statusLabels[request.status] || request.status}
                    </span>
                    <span className="rounded-xl bg-blue-50 px-3 py-2 font-mono text-sm font-bold text-blue-800">
                      Lô #{request.batch_code}
                    </span>
                    <span className="font-bold text-gray-900">{batch.name || 'Chưa có tên thuốc'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : request.id)}
                      className="rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-200"
                    >
                      {isExpanded ? 'Thu gọn' : 'Xem thông tin gửi'}
                    </button>
                    {isPending && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprove(request)}
                          disabled={savingId === request.id}
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {savingId === request.id ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                          Duyệt
                        </button>
                        <button
                          type="button"
                          onClick={() => { setRejectingRequest(request); setRejectionNote(''); }}
                          disabled={savingId === request.id}
                          className="inline-flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          <XCircle size={16} /> Báo thông tin sai
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-gray-100 px-5 py-3 text-xs text-gray-500">
                  <span>Người gửi: <strong className="text-gray-700">{request.requester_name || 'Người dùng'}</strong></span>
                  <span>Gửi lúc: <strong className="text-gray-700">{formatDate(request.created_at)}</strong></span>
                  {request.reviewed_at && <span>Xử lý lúc: <strong className="text-gray-700">{formatDate(request.reviewed_at)}</strong></span>}
                </div>

                {request.status === 'rejected' && request.rejection_note && (
                  <div className="mx-5 mb-4 rounded-xl border border-red-200 bg-red-50 p-4">
                    <p className="mb-1 text-xs font-black uppercase text-red-700">Nội dung cần chỉnh sửa</p>
                    <p className="whitespace-pre-wrap text-sm font-semibold text-red-900">{request.rejection_note}</p>
                  </div>
                )}

                {isExpanded && (
                  <div className="space-y-5 border-t border-gray-100 bg-gray-50/70 p-5">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="rounded-xl bg-white p-4">
                        <p className="mb-1 text-xs font-bold uppercase text-gray-400">Tên lô/thuốc</p>
                        <p className="font-bold text-gray-900">{batch.name || '—'}</p>
                      </div>
                      <div className="rounded-xl bg-white p-4">
                        <p className="mb-1 text-xs font-bold uppercase text-gray-400">Nhà sản xuất</p>
                        <p className="font-bold text-gray-900">{batch.manufacturer || '—'}</p>
                      </div>
                      <div className="rounded-xl bg-white p-4">
                        <p className="mb-1 text-xs font-bold uppercase text-gray-400">Ví sở hữu hiện tại</p>
                        <p className="break-all font-mono text-xs text-gray-700">{batch.currentOwner || '—'}</p>
                      </div>
                      <div className="rounded-xl bg-white p-4">
                        <p className="mb-1 text-xs font-bold uppercase text-gray-400">Ví người tạo</p>
                        <p className="break-all font-mono text-xs text-gray-700">{batch.creator || '—'}</p>
                      </div>
                      <div className="rounded-xl bg-white p-4">
                        <p className="mb-1 text-xs font-bold uppercase text-gray-400">Trạng thái blockchain</p>
                        <p className="font-bold text-gray-900">{['Đã sản xuất', 'Đã kiểm định', 'Đang vận chuyển', 'Đã giao hàng'][Number(batch.status)] || '—'}</p>
                      </div>
                      {snapshot.product && (
                        <div className="flex gap-4 rounded-xl bg-white p-4 sm:col-span-2 lg:col-span-3">
                          {snapshot.product.image_url && (
                            <img
                              src={snapshot.product.image_url}
                              alt={snapshot.product.name || 'Ảnh sản phẩm'}
                              className="h-20 w-20 rounded-xl bg-gray-50 object-contain"
                            />
                          )}
                          <div className="grid flex-1 gap-3 sm:grid-cols-3">
                            <div>
                              <p className="mb-1 text-xs font-bold uppercase text-gray-400">Tên sản phẩm</p>
                              <p className="font-bold text-gray-900">{snapshot.product.name || '—'}</p>
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-bold uppercase text-gray-400">Thương hiệu</p>
                              <p className="font-bold text-gray-900">{snapshot.product.brand || '—'}</p>
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-bold uppercase text-gray-400">Xuất xứ</p>
                              <p className="font-bold text-gray-900">{snapshot.product.country || '—'}</p>
                            </div>
                            <div>
                              <p className="mb-1 text-xs font-bold uppercase text-gray-400">Danh mục</p>
                              <p className="font-bold text-gray-900">{snapshot.product.category || snapshot.product.sub_category || '—'}</p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl bg-white p-4">
                      <h3 className="mb-3 font-black text-gray-800">Hành trình blockchain</h3>
                      {snapshot.timeline?.length ? (
                        <ol className="space-y-3">
                          {snapshot.timeline.map((event, index) => (
                            <li key={`${event.timestamp}-${index}`} className="border-l-2 border-blue-200 pl-3">
                              <p className="text-sm font-bold text-gray-800">{event.description || 'Sự kiện lô hàng'}</p>
                              <p className="mt-1 text-xs text-gray-500">{formatDate(Number(event.timestamp) * 1000)} · {event.actor}</p>
                            </li>
                          ))}
                        </ol>
                      ) : <p className="text-sm text-gray-500">Chưa có sự kiện hành trình.</p>}
                    </div>

                    <div className="rounded-xl bg-white p-4">
                      <h3 className="mb-3 font-black text-gray-800">Giấy tờ đính kèm ({snapshot.documents?.length || 0})</h3>
                      {snapshot.documents?.length ? (
                        <div className="flex flex-wrap gap-2">
                          {snapshot.documents.map((url, index) => (
                            <a key={`${url}-${index}`} href={url} target="_blank" rel="noreferrer" className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100">
                              Mở giấy tờ #{index + 1}
                            </a>
                          ))}
                        </div>
                      ) : <p className="text-sm text-gray-500">Không có giấy tờ đính kèm.</p>}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {rejectingRequest && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-gray-100 p-5">
              <h2 className="text-lg font-black text-gray-900">Thông tin sai ở lô #{rejectingRequest.batch_code}</h2>
              <p className="mt-1 text-sm text-gray-500">Ghi rõ trường thông tin sai và nội dung cần người gửi lưu ý.</p>
            </div>
            <div className="space-y-4 p-5">
              <textarea
                rows={5}
                autoFocus
                value={rejectionNote}
                onChange={(event) => setRejectionNote(event.target.value)}
                placeholder="Ví dụ: Địa chỉ ví sở hữu hiện tại không khớp với hồ sơ..."
                className="w-full rounded-xl border border-gray-200 p-3 outline-none focus:border-red-400"
              />
              <div className="flex gap-3">
                <button type="button" onClick={() => setRejectingRequest(null)} className="flex-1 rounded-xl bg-gray-100 px-4 py-3 font-bold text-gray-700 hover:bg-gray-200">
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={!rejectionNote.trim() || savingId === rejectingRequest.id}
                  className="flex-1 rounded-xl bg-red-600 px-4 py-3 font-bold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {savingId === rejectingRequest.id ? 'Đang lưu...' : 'Gửi ghi chú cho người dùng'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BatchReverification;

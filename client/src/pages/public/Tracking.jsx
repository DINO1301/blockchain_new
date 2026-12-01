import React, { useState, useContext, useEffect, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Web3Context } from '../../context/Web3Context';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../services/supabase';
import { Search, Package, MapPin, Clock, User, CheckCircle2, Loader2, FileText, Image as LucideImage, ExternalLink, QrCode, Map as MapIcon, ShieldCheck, RotateCcw } from 'lucide-react';
import { ethers } from 'ethers';
import { CONTRACT_ADDRESS, CONTRACT_ABI } from '../../utils/constants';
import JourneyMap from '../../components/JourneyMap';

const Tracking = () => {
  const { contract } = useContext(Web3Context);
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  const [searchId, setSearchId] = useState('');
  const [activeTab, setActiveTab] = useState('timeline'); // 'timeline' hoặc 'docs'
  const [batchData, setBatchData] = useState(null);
  const [productDetails, setProductDetails] = useState(null); 
  const [timeline, setTimeline] = useState([]);
  const [docs, setDocs] = useState([]); // Danh sách URL giấy tờ
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reverification, setReverification] = useState(null);
  const [reverificationLoaded, setReverificationLoaded] = useState(false);
  const [submittingReverification, setSubmittingReverification] = useState(false);
  const [reverificationError, setReverificationError] = useState('');

  const fetchReverificationStatus = useCallback(async (batchId) => {
    const { data, error: statusError } = await supabase
      .from('batch_reverification_status')
      .select('*')
      .eq('batch_code', batchId)
      .maybeSingle();

    if (statusError) throw statusError;
    setReverification(data || null);
  }, []);

  const fetchFullData = useCallback(async (id) => {
    if (!id || id.trim() === "") return;
    
    setLoading(true);
    setError('');
    setBatchData(null);
    setProductDetails(null);
    setTimeline([]);
    setDocs([]);
    setReverification(null);
    setReverificationLoaded(false);
    setReverificationError('');

    try {
      let activeContract = contract;

      // --- KHẮC PHỤC LỖI TRÊN DI ĐỘNG (Provider chưa sẵn sàng) ---
      if (!activeContract) {
        const rpcUrl = "https://ethereum-sepolia-rpc.publicnode.com";
        // Sepolia Chain ID: 11155111 - staticNetwork: true
        const readProvider = new ethers.JsonRpcProvider(rpcUrl, 11155111, { staticNetwork: true });
        activeContract = new ethers.Contract(CONTRACT_ADDRESS, CONTRACT_ABI, readProvider);
      }

      // Đảm bảo id là số nguyên (vì Batch ID trong Contract là uint256)
      const numericId = BigInt(id);
      
      // 1. Lấy dữ liệu từ Blockchain
      const batch = await activeContract.getBatchDetails(numericId);
      
      // Xử lý dữ liệu trả về từ Contract (Hỗ trợ cả object và array)
      const b_name = batch.name || batch[0];
      const b_manuf = batch.manufacturer || batch[1];
      const b_owner = batch.currentOwner || batch[2];
      const b_creator = batch.creator || batch[3];
      const b_status = batch.status !== undefined ? Number(batch.status) : Number(batch[4]);

      // 2. Lấy Timeline
      let history = [];
      try {
        history = await activeContract.getBatchTimeline(numericId);
      } catch { console.log("Lô này chưa có lịch sử"); }

      // 3. Lấy Giấy tờ
      let docUrls = [];
      try {
        docUrls = await activeContract.getBatchDocuments(numericId);
      } catch { console.error("Lô này chưa có giấy tờ"); }

      // 4. Lấy dữ liệu từ Supabase (Ảnh mẫu sản phẩm)
      try {
        const { data, error: sbError } = await supabase
          .from('products')
          .select('*')
          .eq('name', b_name)
          .single();
        
        if (!sbError && data) {
          setProductDetails(data);
        }
      } catch (sbErr) {
        console.warn("Lỗi lấy thông tin sản phẩm từ Supabase:", sbErr);
      }

      // Cập nhật State
      setBatchData({
        id: numericId.toString(),
        name: b_name,
        manufacturer: b_manuf,
        currentOwner: b_owner,
        creator: b_creator,
        status: b_status
      });
      setTimeline(history);
      setDocs(docUrls);
      try {
        await fetchReverificationStatus(numericId.toString());
      } catch (statusErr) {
        console.warn('Không tải được trạng thái kiểm tra lại:', statusErr);
        setReverificationError('Chưa tải được trạng thái kiểm tra lại thông tin.');
      } finally {
        setReverificationLoaded(true);
      }

    } catch (err) {
      console.error("LỖI TRA CỨU:", err);
      
      let message = "Không tìm thấy thông tin cho lô thuốc #" + id + ".";
      
      // Phân loại lỗi để báo chính xác cho người dùng
      if (err.message.includes("network") || err.message.includes("fetch")) {
        message = "Lỗi kết nối mạng Blockchain. Vui lòng kiểm tra internet trên điện thoại.";
      } else if (err.message.includes("Chưa kết nối Smart Contract")) {
        message = err.message;
      } else {
        // Hiện lỗi thô để debug nếu không phải lỗi phổ biến
        message = `Lỗi tra cứu lô #${id}: ` + (err.reason || err.message || "Mã không tồn tại.");
      }

      setError(message);
    } finally {
      setLoading(false);
    }
  }, [contract, fetchReverificationStatus]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchId) fetchFullData(searchId);
  };

  const handleRequestReverification = async () => {
    if (!user) {
      navigate('/login');
      return;
    }

    if (!batchData || reverification?.status === 'pending') return;

    setSubmittingReverification(true);
    setReverificationError('');
    try {
      const timelineSnapshot = timeline.map((event) => ({
        description: event.description ?? event[0] ?? '',
        timestamp: String(event.timestamp ?? event[1] ?? ''),
        actor: event.actor ?? event[2] ?? ''
      }));
      const productSnapshot = productDetails ? {
        name: productDetails.name,
        brand: productDetails.brand,
        country: productDetails.country,
        category: productDetails.category,
        sub_category: productDetails.sub_category,
        image_url: productDetails.image_url
      } : null;

      const { error: insertError } = await supabase
        .from('batch_reverification_requests')
        .insert([{
          batch_code: batchData.id,
          requester_id: user.id,
          requester_name: user.full_name || user.email || 'Người dùng',
          batch_snapshot: {
            batch: batchData,
            product: productSnapshot,
            timeline: timelineSnapshot,
            documents: Array.from(docs || [])
          }
        }]);

      if (insertError) throw insertError;
      setReverification({
        batch_code: batchData.id,
        status: 'pending',
        rejection_note: null,
        reviewed_at: null
      });
    } catch (requestError) {
      console.error('Lỗi gửi yêu cầu kiểm tra lại:', requestError);
      setReverificationError(requestError.message || 'Không gửi được yêu cầu. Vui lòng thử lại.');
    } finally {
      setSubmittingReverification(false);
    }
  };

  // Helper: Format ngày tháng từ Timestamp Blockchain
  const formatDate = (timestamp) => {
    if (!timestamp) return "N/A";
    // Blockchain lưu giây, JS dùng mili-giây nên phải nhân 1000
    try {
      return new Date(Number(timestamp) * 1000).toLocaleString('vi-VN', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
      });
    } catch {
      return "N/A";
    }
  };

  useEffect(() => {
    const idFromUrl = searchParams.get('id');
    if (idFromUrl) {
      setSearchId(idFromUrl);
      fetchFullData(idFromUrl);
    }
  }, [searchParams, fetchFullData]); // Chỉ chạy khi URL có ID, không đợi MetaMask nữa

  return (
    <div className="max-w-8xl mx-auto p-4 sm:p-6 pb-20 xl:justify-items-center">
      
      {/* 1. Thanh tìm kiếm */}
      <div className="xl:w-6/12 bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-10 mb-20 text-center">
        <h1 className="text-2xl sm:text-4xl font-black text-primary mb-3 tracking-tight">Tra Cứu Nguồn Gốc</h1>
        <p className="text-gray-500 text-sm sm:text-lg mb-8 max-w-md mx-auto">Nhập mã lô thuốc (Batch ID) để kiểm tra hành trình minh bạch trên Blockchain</p>
        
        <form onSubmit={handleSearch} className="relative max-w-lg mx-auto">
          <input
            type="number"
            placeholder="Nhập ID lô thuốc (VD: 10126)"
            className="w-full pl-12 pr-4 py-4 sm:py-5 rounded-2xl border-2 border-gray-100 focus:border-primary outline-none text-base sm:text-xl shadow-sm transition-all placeholder:text-gray-300"
            value={searchId}
            onChange={(e) => setSearchId(e.target.value)}
          />
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={24} />
          <button 
            type="submit"
            disabled={loading}
            className="absolute right-2 top-2 bottom-2 bg-primary text-white px-5 sm:px-8 rounded-xl font-bold hover:bg-blue-700 transition active:scale-95 flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 className="animate-spin" size={20}/> : "Tra cứu"}
          </button>
        </form>
        {error && (
          <div className="mt-6 p-4 bg-red-50 text-red-600 rounded-xl text-sm font-medium border border-red-100 animate-in fade-in slide-in-from-top-2">
            {error}
          </div>
        )}
      </div>

      {/* 2. Kết quả hiển thị */}
      {batchData && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          
          {/* Cột trái: Thông tin thuốc (Kết hợp Supabase) */}
          <div className="lg:col-span-4">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 lg:sticky lg:top-24">
              <div className="flex flex-col items-center text-center mb-6">
                <div className="relative mb-6">
                  {productDetails?.image_url ? (
                    <img 
                      src={productDetails.image_url} 
                      alt={batchData.name}
                      className="w-24 h-24 sm:w-32 sm:h-32 object-contain bg-gray-50 rounded-3xl p-4 shadow-inner"
                    />
                  ) : (
                    <div className="w-20 h-20 sm:w-24 sm:h-24 bg-blue-50 rounded-3xl flex items-center justify-center text-primary">
                      <Package size={40} />
                    </div>
                  )}
                  <div className="absolute -bottom-2 -right-2 bg-green-500 text-white p-1 rounded-full border-2 border-white">
                    <CheckCircle2 size={12} />
                  </div>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-gray-800 leading-tight mb-2">{batchData.name}</h2>
                <p className="text-[10px] font-medium text-gray-400 uppercase tracking-widest">{batchData.manufacturer}</p>
              </div>
              
              <div className="space-y-3 pt-4 border-t border-gray-50">
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <p className="text-[9px] text-gray-400 uppercase font-black mb-1 tracking-wider">Sở hữu hiện tại</p>
                  <p className="font-mono text-[10px] text-gray-600 break-all leading-relaxed">
                    {batchData.currentOwner && batchData.currentOwner.toString().startsWith("0x0000000000000000000000000000000000000000") 
                      ? "Chưa xác định" 
                      : batchData.currentOwner}
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 bg-green-50 rounded-xl border border-green-100">
                    <div>
                      <p className="text-[9px] text-green-600 uppercase font-black mb-1 tracking-wider">Trạng thái lô</p>
                      <span className="text-xs font-bold text-green-700">
                        {batchData.status === 0 ? "Đã sản xuất" : batchData.status === 1 ? "Đã kiểm định" : batchData.status === 2 ? "Đang vận chuyển" : "Đã giao hàng"}
                      </span>
                    </div>
                    <div className="bg-white p-1.5 rounded-lg text-green-500 shadow-sm">
                      <CheckCircle2 size={16} />
                    </div>
                  </div>

                  {reverification?.status === 'approved' && (
                    <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-800">
                      <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                      <p className="text-xs font-bold">Đã kiểm duyệt lại thông tin</p>
                    </div>
                  )}
                  {reverification?.status === 'pending' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                      Yêu cầu kiểm tra lại đang chờ admin xét duyệt.
                    </div>
                  )}
                  {reverification?.status === 'rejected' && reverification.rejection_note && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-3">
                      <p className="mb-1 text-[9px] font-black uppercase tracking-wider text-red-600">Thông tin cần chỉnh sửa</p>
                      <p className="whitespace-pre-wrap text-xs font-semibold text-red-800">{reverification.rejection_note}</p>
                    </div>
                  )}
                  {reverificationError && (
                    <p className="text-xs font-medium text-red-600">{reverificationError}</p>
                  )}
                  {!reverificationLoaded && (
                    <p className="text-xs font-medium text-gray-500">Đang tải trạng thái yêu cầu...</p>
                  )}
                  {reverificationLoaded && reverification?.status !== 'pending' && (
                    <button
                      type="button"
                      onClick={handleRequestReverification}
                      disabled={submittingReverification}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs font-bold text-blue-700 transition hover:border-blue-200 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submittingReverification
                        ? <Loader2 size={15} className="animate-spin" />
                        : <RotateCcw size={15} />}
                      {reverification?.status === 'approved'
                        ? 'Yêu cầu kiểm tra lại lần nữa'
                        : 'Yêu cầu kiểm tra lại thông tin'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Cột giữa: Timeline & Giấy tờ (Tab) */}
          <div className="lg:col-span-4">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden min-h-[500px]">
              
              {/* Tab Header */}
              <div className="flex p-2 bg-gray-50/50 gap-2">
                <button 
                  onClick={() => setActiveTab('timeline')}
                  className={`flex-1 py-4 rounded-xl text-[10px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-2 transition-all ${activeTab === 'timeline' ? 'bg-white text-primary shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                >
                  <Clock size={16} /> <span className="uppercase">Hành trình</span>
                </button>
                <button 
                  onClick={() => setActiveTab('docs')}
                  className={`flex-1 py-4 rounded-xl text-[10px] sm:text-xs font-black flex flex-col sm:flex-row items-center justify-center gap-2 transition-all ${activeTab === 'docs' ? 'bg-white text-indigo-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                >
                  <FileText size={16} /> <span className="uppercase">Giấy tờ</span>
                </button>
              </div>

              <div className="p-4 sm:p-6">
                {activeTab === 'timeline' ? (
                  /* --- PHẦN HÀNH TRÌNH --- */
                  <div className="space-y-8 relative before:absolute before:inset-0 before:left-4 sm:before:left-5 before:w-0.5 before:bg-gradient-to-b before:from-blue-100 before:to-transparent">
                    {timeline.length > 0 ? (
                      [...timeline].map((event, index) => (
                        <div key={index} className="relative pl-8 sm:pl-10 group">
                          <div className={`absolute left-0 sm:left-1 w-8 h-8 rounded-xl border-4 border-white flex items-center justify-center shadow-md z-10 transition-transform group-hover:scale-110 ${index === 0 ? 'bg-primary text-white ring-4 ring-blue-50' : 'bg-white text-gray-300 border-gray-100'}`}>
                            {index === 0 ? <Package size={14}/> : <MapPin size={14}/>}
                          </div>
                          <div className="bg-white rounded-xl p-4 border border-gray-100 hover:border-blue-100 hover:shadow-lg hover:shadow-blue-50/50 transition-all duration-300">
                            <div className="flex flex-col mb-3">
                              <h3 className="font-black text-gray-800 text-xs sm:text-sm leading-tight mb-1">
                                {event.description}
                              </h3>
                              <div className="flex items-center gap-2 text-gray-400">
                                <Clock size={10} />
                                <span className="text-[9px] font-bold uppercase tracking-wider">
                                  {formatDate(event.timestamp)}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-start gap-2 bg-gray-50/80 p-2 rounded-lg border border-gray-50">
                              <User size={12} className="text-gray-400 mt-0.5" />
                              <div className="min-w-0 flex-1">
                                <p className="font-mono text-[9px] text-gray-500 break-all leading-relaxed">
                                  {event.actor}
                                </p>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-center py-20">
                         <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4 text-gray-200">
                            <Clock size={32} />
                         </div>
                         <p className="text-gray-400 font-bold uppercase text-[10px] tracking-widest">Chưa có lịch sử</p>
                      </div>
                    )}
                  </div>
                ) : activeTab === 'docs' ? (
                  /* --- PHẦN GIẤY TỜ --- */
                  <div className="space-y-4 animate-in fade-in duration-500">
                    {docs.length > 0 ? (
                      <div className="grid grid-cols-1 gap-4">
                        {docs.map((url, index) => (
                          <div key={index} className="group bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-xl hover:shadow-indigo-100 transition-all duration-500">
                            <div className="relative overflow-hidden aspect-video">
                              <img 
                                src={url} 
                                alt={`Giấy tờ ${index + 1}`} 
                                className="w-full h-full object-cover cursor-pointer transition-transform duration-700 group-hover:scale-110"
                                onClick={() => window.open(url, '_blank')}
                              />
                            </div>
                            <div className="p-3 flex justify-between items-center">
                              <span className="text-xs font-black text-gray-800">Ảnh hồ sơ #{index + 1}</span>
                              <a 
                                href={url} 
                                target="_blank" 
                                rel="noreferrer" 
                                className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center hover:bg-indigo-600 hover:text-white transition-colors"
                              >
                                <ExternalLink size={14} />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-center py-20 bg-gray-50 rounded-[30px] border-4 border-dashed border-gray-100">
                        <LucideImage size={48} className="mx-auto text-gray-200 mb-4" />
                        <p className="text-xs text-gray-500 font-medium">Chưa cập nhật giấy tờ pháp lý.</p>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          {/* Cột phải: Bản đồ */}
          <div className="lg:col-span-4 lg:sticky lg:top-24">
            <div className="w-full bg-white rounded-2xl shadow-sm border border-gray-100 p-4">
              <div className="flex items-center gap-2 mb-4 px-2">
                <div className="w-8 h-8 bg-blue-50 text-primary rounded-lg flex items-center justify-center">
                  <MapIcon size={18}/>
                </div>
                <div>
                  <h3 className="text-sm font-black text-gray-800 uppercase tracking-tight">Bản đồ hành trình</h3>
                  <p className="text-[10px] text-gray-400 font-medium">Trực quan hóa lộ trình vận chuyển</p>
                </div>
              </div>
              {/* <JourneyMap timeline={timeline} /> */}
            </div>
          </div>

        </div>
      )}
    </div>
  );
};

export default Tracking;

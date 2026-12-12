import { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Grid3X3,
  List,
  X,
  Trash2,
  Edit3,
  Image as ImageIcon,
  EyeOff,
  RotateCcw,
  Check,
  Sparkles,
} from 'lucide-react';
import { useStore, type Product } from '@/store/useStore';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { MediaManagerModal } from '@/components/MediaManagerModal';
import { toast } from 'sonner';
import {
  GELATO_FORMAT_GROUPS,
  GELATO_CATEGORY_IDS,
  isGelatoProduct,
  isFlavorEnabledInFormat,
  getFlavorFormatImage,
  getFormatDisplayPrice,
  buildDefaultFormatConfig,
  type GelatoFormatKey,
  type ProductFormatConfig,
} from '@/lib/gelatoFormats';

type ActiveTab =
  | { kind: 'all' }
  | { kind: 'format'; formatKey: GelatoFormatKey }
  | { kind: 'category'; categoryId: number };

const DEFAULT_GELATO_SIZES = [
  { name: 'Pequeño (1 sabor)', price: 16000 },
  { name: 'Grande (2 sabores)', price: 22000 },
  { name: 'Litro (2 sabores)', price: 75000 },
];

const ProductsPage = () => {
  const {
    categories,
    products,
    toggleProductAvailability,
    addProduct,
    updateProduct,
    updateProductFormatConfig,
    deleteProduct,
    addCategory,
    syncGelatoSizes,
    handleProductUpdated,
  } = useStore();

  const [showCatForm, setShowCatForm] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatEmoji, setNewCatEmoji] = useState('');
  const [newCatColor, setNewCatColor] = useState('#364266');
  const [activeTab, setActiveTab] = useState<ActiveTab>({ kind: 'all' });
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    categoryId: 1,
    image: '',
    available: true,
    sortOrder: 0,
    sizes: [] as { name: string; price: number }[],
    formatConfig: buildDefaultFormatConfig() as ProductFormatConfig,
  });
  const [syncToAllGelatos, setSyncToAllGelatos] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<{
    mode: 'form' | 'form-format' | 'product';
    id?: number;
    name?: string;
    currentImage?: string;
    formatKey?: GelatoFormatKey;
    formatLabel?: string;
    initialGroup?: string;
  } | null>(null);

  const activeFormatInfo = useMemo(() => {
    if (activeTab.kind !== 'format') return null;
    return GELATO_FORMAT_GROUPS.find(g => g.key === activeTab.formatKey) || null;
  }, [activeTab]);

  // Non-gelato categories (Affogatos, Bebidas, Toppings, plus any custom category > 6)
  const nonGelatoCategories = useMemo(() => {
    return categories.filter(c => !GELATO_CATEGORY_IDS.includes(c.id));
  }, [categories]);

  // Sort gelatos using the same sortOrder logic as POSPage
  const sortGelatos = (list: Product[]) => {
    return [...list].sort((a, b) => {
      const orderA = a.sortOrder ?? (a as any).sort_order ?? 0;
      const orderB = b.sortOrder ?? (b as any).sort_order ?? 0;
      if (orderA !== orderB) return orderA - orderB;
      const catA = Number(a.categoryId || (a as any).category_id);
      const catB = Number(b.categoryId || (b as any).category_id);
      if (catA !== catB) return catA - catB;
      return a.id - b.id;
    });
  };

  // Filtered items depending on activeTab
  const { activeList, hiddenInFormatList } = useMemo(() => {
    const matchesSearch = (p: Product) =>
      !search.trim() || p.name.toLowerCase().includes(search.toLowerCase());

    if (activeTab.kind === 'format') {
      const allGelatos = sortGelatos(products.filter(p => isGelatoProduct(p) && matchesSearch(p)));
      const enabled = allGelatos.filter(p => isFlavorEnabledInFormat(p, activeTab.formatKey));
      const hidden = allGelatos.filter(p => !isFlavorEnabledInFormat(p, activeTab.formatKey));
      return { activeList: enabled, hiddenInFormatList: hidden };
    }

    if (activeTab.kind === 'category') {
      const list = products.filter(p => Number(p.categoryId) === activeTab.categoryId && matchesSearch(p));
      return { activeList: list, hiddenInFormatList: [] as Product[] };
    }

    // All products
    const list = products.filter(matchesSearch);
    return { activeList: list, hiddenInFormatList: [] as Product[] };
  }, [products, activeTab, search]);

  // Helper to get current standard gelato sizes from existing products
  const getReferenceGelatoSizes = () => {
    const ref = products.find(
      p => isGelatoProduct(p) && !p.name.toLowerCase().includes('sin azúcar') && p.sizes && p.sizes.length > 0
    );
    return ref?.sizes ? ref.sizes.map(s => ({ ...s })) : DEFAULT_GELATO_SIZES.map(s => ({ ...s }));
  };

  const openNewProduct = () => {
    setEditingId(null);
    setSyncToAllGelatos(false);
    if (activeTab.kind === 'format') {
      const refSizes = getReferenceGelatoSizes();
      const minPrice = Math.min(...refSizes.map(s => s.price).filter(pr => pr > 0)) || 16000;
      setFormData({
        name: '',
        description: '',
        price: String(minPrice),
        categoryId: 1,
        image: '',
        available: true,
        sortOrder: 0,
        sizes: refSizes,
        formatConfig: buildDefaultFormatConfig(activeTab.formatKey),
      });
    } else if (activeTab.kind === 'category') {
      setFormData({
        name: '',
        description: '',
        price: '',
        categoryId: activeTab.categoryId,
        image: '',
        available: true,
        sortOrder: 0,
        sizes: [],
        formatConfig: buildDefaultFormatConfig(),
      });
    } else {
      setFormData({
        name: '',
        description: '',
        price: '',
        categoryId: 1,
        image: '',
        available: true,
        sortOrder: 0,
        sizes: getReferenceGelatoSizes(),
        formatConfig: buildDefaultFormatConfig(),
      });
    }
    setShowForm(true);
  };

  const openEdit = (id: number) => {
    const p = products.find(pr => pr.id === id);
    if (!p) return;
    const normalizedConfig: ProductFormatConfig = {
      vaso_4oz: {
        enabled: isFlavorEnabledInFormat(p, 'vaso_4oz'),
        image: p.formatConfig?.vaso_4oz?.image ?? null,
      },
      vaso_6oz: {
        enabled: isFlavorEnabledInFormat(p, 'vaso_6oz'),
        image: p.formatConfig?.vaso_6oz?.image ?? null,
      },
      cono: {
        enabled: isFlavorEnabledInFormat(p, 'cono'),
        image: p.formatConfig?.cono?.image ?? null,
      },
      litro: {
        enabled: isFlavorEnabledInFormat(p, 'litro'),
        image: p.formatConfig?.litro?.image ?? null,
      },
    };
    setFormData({
      name: p.name,
      description: p.description || '',
      price: String(p.price),
      categoryId: p.categoryId,
      image: p.image || '',
      available: p.available,
      sortOrder: p.sortOrder ?? (p as any).sort_order ?? 0,
      sizes: p.sizes ? [...p.sizes] : [],
      formatConfig: normalizedConfig,
    });
    setEditingId(id);
    setSyncToAllGelatos(false);
    setShowForm(true);
  };

  const handleSave = async () => {
    const isGelato = GELATO_CATEGORY_IDS.includes(Number(formData.categoryId));

    // If user uploaded a photo only for a single enabled format on a new gelato, use it as fallback main image too
    let resolvedMainImage = formData.image;
    if (isGelato && !resolvedMainImage) {
      const firstCustom =
        formData.formatConfig.vaso_6oz?.image ||
        formData.formatConfig.vaso_4oz?.image ||
        formData.formatConfig.cono?.image ||
        formData.formatConfig.litro?.image ||
        '';
      resolvedMainImage = firstCustom;
    }

    const data: any = {
      name: formData.name,
      description: formData.description,
      price: Number(formData.price) || 0,
      categoryId: formData.categoryId,
      image: resolvedMainImage,
      available: formData.available,
      sortOrder: Number(formData.sortOrder) || 0,
      sizes: formData.sizes.length > 0 ? formData.sizes : null,
      formatConfig: isGelato ? formData.formatConfig : null,
    };

    if (editingId) {
      updateProduct(editingId, data);
    } else {
      addProduct(data);
    }

    if (syncToAllGelatos && formData.sizes.length > 0) {
      try {
        await syncGelatoSizes(formData.sizes);
        toast.success('Precios y tamaños aplicados a todos los helados tradicionales');
      } catch (e) {
        toast.error('Error al sincronizar con los demás helados');
      }
    } else {
      toast.success(editingId ? 'Producto actualizado correctamente' : 'Producto creado correctamente');
    }

    setShowForm(false);
    setEditingId(null);
    setSyncToAllGelatos(false);
    setFormData({
      name: '',
      description: '',
      price: '',
      categoryId: 1,
      image: '',
      available: true,
      sortOrder: 0,
      sizes: [],
      formatConfig: buildDefaultFormatConfig(),
    });
  };

  const handleToggleFormatForProduct = (p: Product, formatKey: GelatoFormatKey, nextEnabled: boolean) => {
    const fmtInfo = GELATO_FORMAT_GROUPS.find(g => g.key === formatKey);
    updateProductFormatConfig(p.id, { formatKey, enabled: nextEnabled });
    if (nextEnabled) {
      toast.success(`"${p.name}" activado en ${fmtInfo?.shortLabel || formatKey}`);
    } else {
      toast.success(`"${p.name}" quitado de ${fmtInfo?.shortLabel || formatKey}`);
    }
  };

  const addSize = () => {
    setFormData({ ...formData, sizes: [...formData.sizes, { name: '', price: 0 }] });
  };
  const updateSize = (idx: number, field: 'name' | 'price', value: string) => {
    const newSizes = [...formData.sizes];
    if (field === 'price') newSizes[idx] = { ...newSizes[idx], price: Number(value) };
    else newSizes[idx] = { ...newSizes[idx], name: value };
    const positivePrices = newSizes.map(s => s.price).filter(p => p > 0);
    setFormData({
      ...formData,
      sizes: newSizes,
      price: positivePrices.length > 0 ? String(Math.min(...positivePrices)) : formData.price,
    });
  };
  const removeSize = (idx: number) => {
    const newSizes = formData.sizes.filter((_, i) => i !== idx);
    const positivePrices = newSizes.map(s => s.price).filter(p => p > 0);
    setFormData({
      ...formData,
      sizes: newSizes,
      price: positivePrices.length > 0 ? String(Math.min(...positivePrices)) : formData.price,
    });
  };

  const openPhotoPickerForCard = (p: Product) => {
    if (activeTab.kind === 'format' && activeFormatInfo) {
      const currentImg = getFlavorFormatImage(p, activeTab.formatKey) || p.image || '';
      setMediaTarget({
        mode: 'product',
        id: p.id,
        name: p.name,
        currentImage: currentImg,
        formatKey: activeTab.formatKey,
        formatLabel: activeFormatInfo.label,
        initialGroup: activeFormatInfo.mediaGroup,
      });
    } else {
      setMediaTarget({
        mode: 'product',
        id: p.id,
        name: p.name,
        currentImage: p.image || '',
      });
    }
    setMediaModalOpen(true);
  };

  const renderCardImage = (p: Product) => {
    if (activeTab.kind === 'format') {
      return getFlavorFormatImage(p, activeTab.formatKey);
    }
    return p.image;
  };

  const renderCardPrice = (p: Product) => {
    if (activeTab.kind === 'format') {
      const fmtPrice = getFormatDisplayPrice(p, activeTab.formatKey);
      if (activeTab.formatKey === 'cono') {
        const small = getFormatDisplayPrice(p, 'vaso_4oz');
        const large = getFormatDisplayPrice(p, 'vaso_6oz');
        return small !== large ? `${formatPrice(small)} / ${formatPrice(large)}` : formatPrice(fmtPrice);
      }
      return formatPrice(fmtPrice);
    }
    return p.sizes ? `Desde ${formatPrice(p.price)}` : formatPrice(p.price);
  };

  const isGelatoForm = GELATO_CATEGORY_IDS.includes(Number(formData.categoryId));

  return (
    <div className="space-y-4 font-sans p-4 lg:p-6 max-w-7xl mx-auto">
      {/* Header controls */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar producto o sabor..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#364266]/15 bg-white text-sm outline-none focus:ring-2 focus:ring-[#364266]"
          />
        </div>
        <button
          onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
          className="w-10 h-10 rounded-xl border border-[#364266]/15 bg-white flex items-center justify-center text-[#364266] hover:bg-[#FAF8EA]"
        >
          {viewMode === 'grid' ? <List size={18} /> : <Grid3X3 size={18} />}
        </button>
        <button
          onClick={() => {
            setMediaTarget(null);
            setMediaModalOpen(true);
          }}
          className="h-10 px-3 sm:px-4 rounded-xl border border-[#364266]/20 bg-white hover:bg-[#FAF8EA] text-[#364266] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
          title="Abrir explorador de fotos y subir imágenes"
        >
          <ImageIcon size={15} className="text-[#897863]" />
          <span className="hidden sm:inline">Galería de Fotos</span>
        </button>
        <button
          onClick={openNewProduct}
          className="h-10 px-4 rounded-xl bg-[#364266] text-[#FEF3DE] hover:bg-[#242D49] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all shrink-0"
        >
          <Plus size={16} />
          <span>{activeFormatInfo ? `Agregar en ${activeFormatInfo.shortLabel}` : 'Agregar Producto'}</span>
        </button>
      </div>

      {/* Format & Category Navigation Tabs */}
      <div className="space-y-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar items-center">
          {/* All Products */}
          <button
            onClick={() => setActiveTab({ kind: 'all' })}
            className={cn(
              'px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-sm flex items-center gap-1.5',
              activeTab.kind === 'all'
                ? 'bg-[#364266] text-[#FEF3DE] ring-2 ring-[#364266]/30'
                : 'bg-white text-[#364266] border border-[#364266]/10 hover:bg-[#FAF8EA]'
            )}
          >
            <span>📋</span>
            <span>Todos</span>
            <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', activeTab.kind === 'all' ? 'bg-white/20' : 'bg-gray-100 text-gray-600')}>
              {products.length}
            </span>
          </button>

          <div className="h-5 w-px bg-[#364266]/15 mx-0.5 shrink-0" />

          {/* 4 Gelato Format Groups (Vaso 4 oz, Vaso 6 oz, Conos, Litro) */}
          {GELATO_FORMAT_GROUPS.map(fmt => {
            const isSelected = activeTab.kind === 'format' && activeTab.formatKey === fmt.key;
            const enabledCount = products.filter(
              p => isGelatoProduct(p) && isFlavorEnabledInFormat(p, fmt.key)
            ).length;
            return (
              <button
                key={fmt.key}
                onClick={() => setActiveTab({ kind: 'format', formatKey: fmt.key })}
                className={cn(
                  'px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-sm flex items-center gap-1.5',
                  isSelected
                    ? 'bg-[#364266] text-[#FEF3DE] ring-2 ring-[#C6BF81]'
                    : 'bg-white text-[#364266] border border-[#364266]/15 hover:bg-[#FAF8EA]'
                )}
              >
                <span>{fmt.emoji}</span>
                <span>{fmt.shortLabel}</span>
                <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', isSelected ? 'bg-[#C6BF81]/30 text-[#FEF3DE]' : 'bg-[#FAF8EA] text-[#897863]')}>
                  {enabledCount}
                </span>
              </button>
            );
          })}

          <div className="h-5 w-px bg-[#364266]/15 mx-0.5 shrink-0" />

          {/* Non-Gelato Categories (Affogatos, Bebidas, Toppings, custom) */}
          {nonGelatoCategories.map(c => {
            const isSelected = activeTab.kind === 'category' && activeTab.categoryId === c.id;
            const count = products.filter(p => Number(p.categoryId) === c.id).length;
            return (
              <button
                key={c.id}
                onClick={() => setActiveTab({ kind: 'category', categoryId: c.id })}
                className={cn(
                  'px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all shadow-sm flex items-center gap-1.5',
                  isSelected
                    ? 'bg-[#364266] text-[#FEF3DE]'
                    : 'bg-white text-[#364266] border border-[#364266]/10 hover:bg-[#FAF8EA]'
                )}
              >
                <span>{c.emoji}</span>
                <span>{c.name}</span>
                <span className={cn('px-1.5 py-0.2 rounded-full text-[10px]', isSelected ? 'bg-white/20' : 'bg-gray-100 text-gray-600')}>
                  {count}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => setShowCatForm(!showCatForm)}
            className="px-2.5 py-2 rounded-xl text-xs font-bold bg-white text-[#364266] border border-[#364266]/10 hover:bg-[#FAF8EA] shrink-0"
            title="Crear nueva categoría"
          >
            <Plus size={14} />
          </button>
        </div>

        {/* Contextual Format Info Banner */}
        {activeFormatInfo && (
          <div className="bg-[#FAF8EA] border border-[#C6BF81]/60 rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-2.5">
              <span className="text-xl">{activeFormatInfo.emoji}</span>
              <div>
                <p className="text-xs font-bold text-[#242D49]">
                  Administrando: {activeFormatInfo.label}
                </p>
                <p className="text-[11px] text-[#6B5E4F]">
                  Las fotos que cambies o los sabores que quites aquí <strong className="text-[#364266]">solo afectan a {activeFormatInfo.shortLabel}</strong> sin dañar los demás formatos.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-[#364266] bg-white px-3 py-1 rounded-xl border border-[#364266]/10 shrink-0 self-start sm:self-center">
              {activeList.length} activos {hiddenInFormatList.length > 0 ? `• ${hiddenInFormatList.length} ocultos` : ''}
            </span>
          </div>
        )}
      </div>

      {showCatForm && (
        <div className="flex gap-2 items-end flex-wrap bg-[#FAF8EA] rounded-2xl border border-[#C6BF81]/50 p-3 shadow-sm">
          <div>
            <label className="text-[10px] text-[#897863] font-bold block mb-0.5">Emoji</label>
            <input value={newCatEmoji} onChange={e => setNewCatEmoji(e.target.value)} placeholder="🍦"
              className="w-14 px-2 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-center outline-none" />
          </div>
          <div className="flex-1 min-w-[140px]">
            <label className="text-[10px] text-[#897863] font-bold block mb-0.5">Nombre</label>
            <input value={newCatName} onChange={e => setNewCatName(e.target.value)} placeholder="Nueva categoría"
              className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-[#897863] font-bold block mb-0.5">Color</label>
            <input type="color" value={newCatColor} onChange={e => setNewCatColor(e.target.value)}
              className="w-10 h-8 rounded border border-gray-200 cursor-pointer bg-white" />
          </div>
          <button onClick={() => {
            if (newCatName && newCatEmoji) {
              addCategory({ name: newCatName, emoji: newCatEmoji, color: newCatColor });
              setNewCatName(''); setNewCatEmoji(''); setNewCatColor('#364266'); setShowCatForm(false);
            }
          }} disabled={!newCatName || !newCatEmoji}
            className="px-4 py-2 rounded-xl bg-[#364266] text-[#FEF3DE] text-xs font-bold disabled:opacity-40 shadow-sm">
            Crear
          </button>
          <button onClick={() => setShowCatForm(false)} className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs hover:bg-gray-50">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Active Products Grid or List */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {activeList.map(p => {
            const cat = categories.find(c => c.id === p.categoryId);
            const displayImg = renderCardImage(p);
            const isWhiteBg = activeFormatInfo?.whiteCard ?? false;
            const isGelato = isGelatoProduct(p);

            return (
              <div
                key={p.id}
                className={cn(
                  'bg-white rounded-2xl border border-[#364266]/10 shadow-sm p-3 flex flex-col justify-between group',
                  !p.available && 'opacity-60'
                )}
              >
                <div>
                  <div
                    className={cn(
                      'relative cursor-pointer group/img overflow-hidden rounded-xl mb-2',
                      isWhiteBg ? 'bg-white border border-gray-100' : 'bg-[#FAF8EA]/60'
                    )}
                    onClick={() => openPhotoPickerForCard(p)}
                    title={
                      activeFormatInfo
                        ? `Cambiar foto solo para ${activeFormatInfo.shortLabel}`
                        : 'Haz clic para cambiar la foto del producto'
                    }
                  >
                    {displayImg ? (
                      <img
                        src={displayImg}
                        alt={p.name}
                        className="w-full aspect-square object-contain p-1.5 transition-transform duration-300 group-hover/img:scale-105"
                      />
                    ) : (
                      <div className="w-full aspect-square flex items-center justify-center text-3xl bg-[#FAF8EA] transition-transform duration-300 group-hover/img:scale-105">
                        {cat?.emoji || '🍨'}
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover/img:opacity-100 flex items-center justify-center transition-opacity text-white text-[11px] font-bold gap-1 rounded-xl text-center px-2">
                      <ImageIcon size={14} />
                      <span>{activeFormatInfo ? `Foto ${activeFormatInfo.shortLabel}` : 'Cambiar Foto'}</span>
                    </div>
                  </div>

                  <p className="text-xs font-bold text-[#242D49] truncate">{p.name}</p>
                  <p className="text-[11px] text-[#897863] truncate">
                    {activeFormatInfo ? `${activeFormatInfo.emoji} ${activeFormatInfo.shortLabel}` : cat?.name}
                  </p>
                  <p className="text-sm font-bold text-[#344268] mt-1">{renderCardPrice(p)}</p>

                  {/* In "All" tab, show quick format badges for gelatos */}
                  {activeTab.kind === 'all' && isGelato && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {GELATO_FORMAT_GROUPS.map(fg => {
                        const on = isFlavorEnabledInFormat(p, fg.key);
                        return (
                          <button
                            key={fg.key}
                            type="button"
                            onClick={() => handleToggleFormatForProduct(p, fg.key, !on)}
                            title={on ? `Activo en ${fg.shortLabel} (clic para quitar)` : `Oculto en ${fg.shortLabel} (clic para activar)`}
                            className={cn(
                              'px-1.5 py-0.5 rounded text-[9px] font-bold transition-all border',
                              on
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-gray-100 text-gray-400 border-gray-200 line-through hover:bg-gray-200'
                            )}
                          >
                            {fg.key === 'vaso_4oz' ? '4oz' : fg.key === 'vaso_6oz' ? '6oz' : fg.key === 'cono' ? 'Cono' : 'Litro'}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between mt-3 pt-2 border-t border-gray-100 gap-1">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openEdit(p.id)}
                      className="text-xs text-[#364266] hover:underline font-bold flex items-center gap-0.5"
                    >
                      <Edit3 size={11} /> Editar
                    </button>
                    <button
                      onClick={() => openPhotoPickerForCard(p)}
                      className="text-xs text-[#364266] hover:underline font-bold flex items-center gap-0.5"
                      title={activeFormatInfo ? `Cambiar foto solo en ${activeFormatInfo.shortLabel}` : 'Cambiar foto'}
                    >
                      <ImageIcon size={11} /> Foto
                    </button>
                    {activeTab.kind === 'format' && activeFormatInfo ? (
                      <button
                        onClick={() => handleToggleFormatForProduct(p, activeTab.formatKey, false)}
                        className="text-xs text-red-600 hover:underline font-semibold flex items-center gap-0.5"
                        title={`Quitar "${p.name}" de ${activeFormatInfo.shortLabel}`}
                      >
                        <EyeOff size={12} />
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          if (window.confirm(`¿Eliminar permanentemente el producto "${p.name}" de todos los formatos?`)) {
                            deleteProduct(p.id);
                          }
                        }}
                        className="text-xs text-red-600 hover:underline font-semibold flex items-center gap-0.5"
                        title="Eliminar producto permanentemente"
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>

                  {activeTab.kind === 'format' ? (
                    <button
                      onClick={() => handleToggleFormatForProduct(p, activeTab.formatKey, false)}
                      title={`Visible en ${activeFormatInfo?.shortLabel} — clic para quitar de este formato`}
                      className="w-8 h-4 rounded-full relative transition-colors bg-emerald-500 shrink-0"
                    >
                      <div className="absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform left-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => toggleProductAvailability(p.id)}
                      title={p.available ? 'Disponible' : 'Agotado'}
                      className={cn('w-8 h-4 rounded-full relative transition-colors shrink-0', p.available ? 'bg-emerald-500' : 'bg-gray-300')}
                    >
                      <div className={cn('absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform', p.available ? 'left-4' : 'left-0.5')} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {activeList.map(p => {
            const cat = categories.find(c => c.id === p.categoryId);
            const displayImg = renderCardImage(p);
            const isGelato = isGelatoProduct(p);

            return (
              <div
                key={p.id}
                className={cn(
                  'bg-white rounded-2xl border border-[#364266]/10 shadow-sm p-3 flex items-center gap-3',
                  !p.available && 'opacity-60'
                )}
              >
                <div
                  className="relative cursor-pointer group/listimg shrink-0 overflow-hidden rounded-xl"
                  onClick={() => openPhotoPickerForCard(p)}
                  title={activeFormatInfo ? `Cambiar foto de ${activeFormatInfo.shortLabel}` : 'Haz clic para cambiar la foto'}
                >
                  {displayImg ? (
                    <img
                      src={displayImg}
                      alt={p.name}
                      className="w-12 h-12 object-contain bg-[#FAF8EA] p-1 transition-transform group-hover/listimg:scale-105"
                    />
                  ) : (
                    <div className="w-12 h-12 flex items-center justify-center text-xl shrink-0 bg-[#FAF8EA] transition-transform group-hover/listimg:scale-105">
                      {cat?.emoji || '🍨'}
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/listimg:opacity-100 flex items-center justify-center transition-opacity text-white rounded-xl">
                    <ImageIcon size={13} />
                  </div>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-[#242D49] truncate">{p.name}</p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs text-[#897863]">{cat?.name}</p>
                    {activeTab.kind === 'all' && isGelato && (
                      <div className="flex gap-1">
                        {GELATO_FORMAT_GROUPS.map(fg => {
                          const on = isFlavorEnabledInFormat(p, fg.key);
                          return (
                            <button
                              key={fg.key}
                              type="button"
                              onClick={() => handleToggleFormatForProduct(p, fg.key, !on)}
                              className={cn(
                                'px-1.5 py-0.2 rounded text-[9px] font-bold border',
                                on ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-gray-100 text-gray-400 border-gray-200 line-through'
                              )}
                            >
                              {fg.shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
                <span className="font-bold text-sm text-[#344268] shrink-0">{renderCardPrice(p)}</span>
                <button
                  onClick={() => openPhotoPickerForCard(p)}
                  className="text-xs text-[#364266] font-bold px-2 py-1 rounded-lg hover:bg-gray-100 flex items-center gap-1"
                >
                  <ImageIcon size={12} /> Foto
                </button>
                <button onClick={() => openEdit(p.id)} className="text-xs text-[#364266] font-bold px-2 py-1 rounded-lg hover:bg-gray-100">
                  Editar
                </button>
                {activeTab.kind === 'format' && activeFormatInfo ? (
                  <button
                    onClick={() => handleToggleFormatForProduct(p, activeTab.formatKey, false)}
                    className="text-xs text-red-600 font-bold px-2 py-1 rounded-lg hover:bg-red-50 flex items-center gap-1"
                    title={`Quitar de ${activeFormatInfo.shortLabel}`}
                  >
                    <EyeOff size={13} /> Quitar
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      if (window.confirm(`¿Eliminar "${p.name}" permanentemente?`)) deleteProduct(p.id);
                    }}
                    className="text-red-500 p-1 rounded-lg hover:bg-red-50"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
                {activeTab.kind !== 'format' && (
                  <button
                    onClick={() => toggleProductAvailability(p.id)}
                    className={cn('w-8 h-4 rounded-full relative transition-colors shrink-0', p.available ? 'bg-emerald-500' : 'bg-gray-300')}
                  >
                    <div className={cn('absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-transform', p.available ? 'left-4' : 'left-0.5')} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Hidden / Removed from this format section */}
      {activeTab.kind === 'format' && activeFormatInfo && hiddenInFormatList.length > 0 && (
        <div className="mt-6 pt-4 border-t border-dashed border-[#364266]/20 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <EyeOff size={15} className="text-[#897863]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#897863]">
                Quitados / Desactivados en {activeFormatInfo.shortLabel} ({hiddenInFormatList.length})
              </h3>
            </div>
            <span className="text-[11px] text-gray-500">
              No aparecen en el POS para {activeFormatInfo.shortLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {hiddenInFormatList.map(p => {
              const displayImg = getFlavorFormatImage(p, activeTab.formatKey);
              return (
                <div
                  key={p.id}
                  className="bg-gray-50/90 rounded-2xl border border-dashed border-gray-300 p-3 flex flex-col justify-between opacity-75 hover:opacity-100 transition-opacity"
                >
                  <div>
                    <div className="w-full aspect-square rounded-xl bg-white/80 flex items-center justify-center p-1.5 mb-2 grayscale">
                      {displayImg ? (
                        <img src={displayImg} alt={p.name} className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-3xl">🍨</span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-gray-600 truncate">{p.name}</p>
                    <p className="text-[10px] text-gray-400">Oculto en {activeFormatInfo.shortLabel}</p>
                  </div>

                  <div className="flex items-center justify-between gap-1.5 mt-3 pt-2 border-t border-gray-200">
                    <button
                      onClick={() => handleToggleFormatForProduct(p, activeTab.formatKey, true)}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center gap-1 shadow-xs"
                    >
                      <RotateCcw size={11} /> Activar aquí
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`¿Eliminar "${p.name}" permanentemente de TODOS los formatos?`)) {
                          deleteProduct(p.id);
                        }
                      }}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-100"
                      title="Eliminar producto permanentemente de todo el sistema"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Form Modal */}
      <AnimatePresence>
        {showForm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setShowForm(false)}
          >
            <motion.div
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
              className="bg-white rounded-3xl w-full max-w-lg p-6 max-h-[88vh] overflow-y-auto shadow-2xl border border-[#364266]/10"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <h2 className="font-bold text-lg text-[#364266]">
                  {editingId ? 'Editar' : 'Nuevo'} Producto
                </h2>
                <button
                  onClick={() => setShowForm(false)}
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="font-bold text-[#364266] mb-1 block">Nombre</label>
                  <input
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Ej. Brownie, Crispeta, Maracuyá..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-[#364266]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#364266] mb-1 block">Descripción</label>
                  <input
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Ej. Gelato artesanal cremoso"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-[#364266]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-bold text-[#364266] mb-1 block">Categoría</label>
                    <select
                      value={formData.categoryId}
                      onChange={e => setFormData({ ...formData, categoryId: Number(e.target.value) })}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#364266] bg-white"
                    >
                      {categories.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.emoji} {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      className="font-bold text-[#364266] mb-1 block"
                      title="Menor número aparece de primero en la lista (ej: 1 arriba, 99 al final)"
                    >
                      Orden (Prioridad)
                    </label>
                    <input
                      type="number"
                      value={formData.sortOrder}
                      onChange={e => setFormData({ ...formData, sortOrder: Number(e.target.value) })}
                      placeholder="0"
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs sm:text-sm outline-none focus:ring-2 focus:ring-[#364266]"
                    />
                  </div>
                </div>

                {formData.sizes.length === 0 && (
                  <div>
                    <label className="font-bold text-[#364266] mb-1 block">Precio (COP)</label>
                    <input
                      type="number"
                      value={formData.price}
                      onChange={e => setFormData({ ...formData, price: e.target.value })}
                      placeholder="16000"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-base font-bold text-[#344268] outline-none focus:ring-2 focus:ring-[#364266]"
                    />
                  </div>
                )}

                {/* Sizes editor */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-[#364266]">Tamaños / Precios por Presentación</label>
                    <button type="button" onClick={addSize} className="text-xs text-[#364266] font-bold flex items-center gap-1">
                      <Plus size={12} /> Agregar
                    </button>
                  </div>
                  {formData.sizes.length === 0 ? (
                    <p className="text-[10px] text-gray-500">
                      Precio único fijado arriba. Agrega tamaños si el producto maneja varias presentaciones.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {formData.sizes.map((s, i) => (
                        <div key={i} className="flex gap-2 items-center">
                          <input
                            value={s.name}
                            onChange={e => updateSize(i, 'name', e.target.value)}
                            placeholder="Ej: Pequeño (1 sabor)"
                            className="flex-1 px-3 py-2 rounded-lg border border-gray-200 text-xs outline-none"
                          />
                          <input
                            type="number"
                            value={s.price || ''}
                            onChange={e => updateSize(i, 'price', e.target.value)}
                            placeholder="Precio"
                            className="w-24 px-3 py-2 rounded-lg border border-gray-200 text-xs font-bold text-[#344268] outline-none"
                          />
                          <button type="button" onClick={() => removeSize(i)} className="text-red-500 shrink-0">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {formData.sizes.length > 0 && isGelatoForm && (
                    <div className="mt-2 p-2.5 rounded-xl bg-[#FAF8EA] border border-[#C6BF81]/50 flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="sync-all-gelatos-check"
                        checked={syncToAllGelatos}
                        onChange={e => setSyncToAllGelatos(e.target.checked)}
                        className="rounded border-[#364266]/30 text-[#364266] focus:ring-[#364266]"
                      />
                      <label htmlFor="sync-all-gelatos-check" className="text-[11px] font-bold text-[#364266] cursor-pointer leading-tight">
                        🍨 Aplicar estos tamaños y precios a todos los helados tradicionales
                      </label>
                    </div>
                  )}
                </div>

                {/* Per-Format Photos & Visibility Matrix for Gelatos */}
                {isGelatoForm ? (
                  <div className="p-3.5 rounded-2xl bg-[#FAF8EA]/80 border border-[#C6BF81]/60 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="font-bold text-[#364266] flex items-center gap-1.5">
                          <Sparkles size={13} className="text-[#897863]" />
                          <span>Fotos y Visibilidad por Formato</span>
                        </label>
                        <p className="text-[10px] text-[#6B5E4F]">
                          Activa dónde sale este sabor y elige una foto independiente para cada formato.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData(prev => ({
                            ...prev,
                            formatConfig: {
                              vaso_4oz: { ...prev.formatConfig.vaso_4oz, enabled: true },
                              vaso_6oz: { ...prev.formatConfig.vaso_6oz, enabled: true },
                              cono: { ...prev.formatConfig.cono, enabled: true },
                              litro: { ...prev.formatConfig.litro, enabled: true },
                            },
                          }))
                        }
                        className="text-[10px] font-bold px-2 py-1 rounded-lg bg-white border border-[#364266]/15 text-[#364266] hover:bg-[#364266] hover:text-[#FEF3DE] transition-colors shrink-0"
                      >
                        Activar todos
                      </button>
                    </div>

                    <div className="space-y-2">
                      {GELATO_FORMAT_GROUPS.map(fg => {
                        const entry = formData.formatConfig[fg.key] || { enabled: true };
                        const enabled = entry.enabled !== false;
                        const previewUrl = getFlavorFormatImage(
                          { name: formData.name, image: formData.image, formatConfig: formData.formatConfig },
                          fg.key
                        );

                        return (
                          <div
                            key={fg.key}
                            className={cn(
                              'flex items-center gap-2.5 p-2 rounded-xl border transition-all',
                              enabled ? 'bg-white border-[#364266]/15' : 'bg-gray-100/80 border-gray-200 opacity-65'
                            )}
                          >
                            {/* Toggle Checkbox */}
                            <button
                              type="button"
                              onClick={() =>
                                setFormData(prev => ({
                                  ...prev,
                                  formatConfig: {
                                    ...prev.formatConfig,
                                    [fg.key]: {
                                      ...(prev.formatConfig[fg.key] || {}),
                                      enabled: !enabled,
                                    },
                                  },
                                }))
                              }
                              className={cn(
                                'w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors',
                                enabled ? 'bg-emerald-600 border-emerald-600 text-white' : 'bg-white border-gray-300 text-transparent'
                              )}
                              title={enabled ? `Quitar de ${fg.shortLabel}` : `Mostrar en ${fg.shortLabel}`}
                            >
                              <Check size={12} strokeWidth={3} />
                            </button>

                            {/* Preview Thumbnail */}
                            <div className="w-10 h-10 rounded-lg border border-gray-200 bg-white overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                              {previewUrl ? (
                                <img src={previewUrl} alt={fg.shortLabel} className="max-h-full max-w-full object-contain" />
                              ) : (
                                <span className="text-lg">{fg.emoji}</span>
                              )}
                            </div>

                            {/* Label */}
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-[#242D49] truncate">
                                {fg.emoji} {fg.label}
                              </p>
                              <p className="text-[10px] text-[#897863] truncate">
                                {!enabled
                                  ? 'Oculto en este formato'
                                  : entry.image
                                  ? 'Foto personalizada asignada'
                                  : 'Usando foto por defecto'}
                              </p>
                            </div>

                            {/* Actions: Choose/Upload Photo for this format */}
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setMediaTarget({
                                    mode: 'form-format',
                                    name: formData.name || 'Nuevo sabor',
                                    currentImage: previewUrl || '',
                                    formatKey: fg.key,
                                    formatLabel: fg.label,
                                    initialGroup: fg.mediaGroup,
                                  });
                                  setMediaModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#364266] text-[#FEF3DE] hover:bg-[#242D49] text-[10px] font-bold flex items-center gap-1"
                              >
                                <ImageIcon size={11} /> Foto
                              </button>
                              {entry.image && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData(prev => ({
                                      ...prev,
                                      formatConfig: {
                                        ...prev.formatConfig,
                                        [fg.key]: {
                                          ...(prev.formatConfig[fg.key] || { enabled: true }),
                                          image: null,
                                        },
                                      },
                                    }))
                                  }
                                  className="p-1 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50"
                                  title="Quitar foto personalizada de este formato"
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  /* Non-Gelato Single Image Picker */
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-[#364266]">Imagen del Producto</label>
                      <button
                        type="button"
                        onClick={() => {
                          setMediaTarget({
                            mode: 'form',
                            name: formData.name,
                            currentImage: formData.image,
                            initialGroup: 'Bebidas & Toppings',
                          });
                          setMediaModalOpen(true);
                        }}
                        className="text-xs px-2.5 py-1 rounded-lg bg-[#364266] text-[#FEF3DE] hover:bg-[#242D49] font-bold flex items-center gap-1.5 shadow-sm transition-all"
                      >
                        <ImageIcon size={13} /> 🖼️ Explorador / Subir Foto
                      </button>
                    </div>
                    <div className="flex gap-2 items-center">
                      <input
                        value={formData.image}
                        onChange={e => setFormData({ ...formData, image: e.target.value })}
                        placeholder="/images/products/... o URL"
                        className="flex-1 px-3.5 py-2 rounded-xl border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-[#364266]"
                      />
                      {formData.image && (
                        <div className="w-10 h-10 rounded-lg border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center bg-gray-50 p-0.5">
                          <img src={formData.image} alt="Preview" className="max-h-full max-w-full object-contain" />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex gap-2 pt-2">
                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar "${formData.name}" permanentemente de TODOS los formatos?`)) {
                          deleteProduct(editingId);
                          setShowForm(false);
                          setEditingId(null);
                        }
                      }}
                      className="px-3.5 py-3 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 font-bold text-xs flex items-center gap-1"
                      title="Eliminar producto permanentemente"
                    >
                      <Trash2 size={14} /> Eliminar
                    </button>
                  )}
                  <button
                    onClick={handleSave}
                    disabled={!formData.name || (!formData.price && formData.sizes.length === 0)}
                    className="flex-1 py-3 rounded-xl bg-[#364266] text-[#FEF3DE] hover:bg-[#242D49] font-bold text-sm disabled:opacity-40 shadow-md"
                  >
                    {editingId ? 'Guardar Cambios' : 'Crear Producto'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Media Manager / File Explorer Modal */}
      <MediaManagerModal
        isOpen={mediaModalOpen}
        onClose={() => {
          setMediaModalOpen(false);
          setMediaTarget(null);
        }}
        currentImageUrl={mediaTarget?.currentImage || formData.image}
        productName={mediaTarget?.name || (mediaTarget?.mode === 'form' ? formData.name : undefined)}
        productId={mediaTarget?.mode === 'product' ? mediaTarget.id : undefined}
        formatKey={mediaTarget?.formatKey}
        formatLabel={mediaTarget?.formatLabel}
        initialGroup={mediaTarget?.initialGroup}
        onSelectImage={url => {
          if (mediaTarget?.mode === 'form-format' && mediaTarget.formatKey) {
            const fk = mediaTarget.formatKey;
            setFormData(prev => ({
              ...prev,
              ...(fk === 'vaso_6oz' ? { image: url } : {}),
              formatConfig: {
                ...prev.formatConfig,
                [fk]: {
                  ...(prev.formatConfig[fk] || { enabled: true }),
                  image: url,
                },
              },
            }));
          } else if (mediaTarget?.mode === 'form' || showForm) {
            setFormData(prev => ({ ...prev, image: url }));
          }
        }}
        onImageSavedToProduct={(productId, newImageUrl, updatedProduct) => {
          if (updatedProduct && updatedProduct.id) {
            handleProductUpdated(updatedProduct);
          } else if (mediaTarget?.formatKey) {
            updateProductFormatConfig(productId, {
              formatKey: mediaTarget.formatKey,
              image: newImageUrl,
            });
          } else {
            updateProduct(productId, { image: newImageUrl });
          }
        }}
      />
    </div>
  );
};

export default ProductsPage;

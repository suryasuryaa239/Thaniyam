import React, { useState } from 'react';
import { 
  ChevronRight, ArrowLeft, ShieldCheck, 
  AlertCircle, Lock, Loader2, CreditCard, 
  Banknote, Sparkles 
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { apiUrl } from '../config/api';

const INDIAN_STATES = [
  'Tamil Nadu', 'Kerala', 'Karnataka', 'Andhra Pradesh', 'Telangana',
  'Maharashtra', 'Puducherry', 'Goa', 'Gujarat', 'Delhi', 'Other'
];

export default function CheckoutPage({ 
  onNavigateHome, 
  onNavigateShop, 
  onNavigateCart, 
  onOrderSuccess 
}) {
  const { cartItems, totalItems, cartSubtotal, clearCart } = useCart();

  const [formData, setFormData] = useState({
    fullName: '',
    mobile: '',
    email: '',
    addressLine: '',
    city: '',
    district: '',
    state: 'Tamil Nadu',
    pincode: '',
    deliveryNotes: ''
  });

  const [errors, setErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverError, setServerError] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('razorpay'); // 'razorpay' | 'cod'

  // Helper to dynamically ensure Razorpay checkout SDK is loaded
  // Helper to safely parse API responses and avoid unexpected token '<' HTML errors
  const parseApiResponse = async (res, defaultErrMsg = 'Server request failed.') => {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        return await res.json();
      } catch (jsonErr) {
        console.error('Failed to parse JSON body:', jsonErr);
      }
    }
    const rawText = await res.text();
    console.error(`Non-JSON response from server (Status ${res.status}):`, rawText.slice(0, 300));
    if (res.status === 404) {
      throw new Error('Order service endpoint not found (404). Please ensure backend is running.');
    }
    if (res.status >= 500) {
      throw new Error(`Server temporarily unavailable (${res.status}). Please try again in a moment.`);
    }
    throw new Error(defaultErrMsg);
  };

  const loadRazorpaySDK = () => {
    return new Promise((resolve) => {
      if (typeof window !== 'undefined' && window.Razorpay) {
        return resolve(true);
      }
      const existing = document.querySelector('script[src*="checkout.razorpay.com"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(true));
        existing.addEventListener('error', () => resolve(false));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  // If cart is empty, redirect or show message
  if (cartItems.length === 0) {
    return (
      <div className="checkout-page">
        <div className="checkout-page-container">
          <div className="empty-cart-card">
            <div className="empty-cart-icon-wrap">
              <AlertCircle size={44} color="#d97706" />
            </div>
            <h2 className="empty-cart-title">Your shopping basket is empty</h2>
            <p className="empty-cart-desc">
              You must have at least one product in your cart to proceed with checkout.
            </p>
            <button className="btn-primary" onClick={() => onNavigateShop('all')}>
              <span>Browse Products</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const validateField = (name, value) => {
    let error = '';
    const trimmed = (value || '').trim();

    switch (name) {
      case 'fullName':
        if (!trimmed) error = 'Full name is required';
        else if (trimmed.length < 2) error = 'Name must be at least 2 characters';
        break;
      case 'mobile':
        if (!trimmed) error = 'Mobile number is required';
        else if (!/^[6-9]\d{9}$/.test(trimmed)) error = 'Enter a valid 10-digit Indian mobile number';
        break;
      case 'email':
        if (trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
          error = 'Please enter a valid email address';
        }
        break;
      case 'addressLine':
        if (!trimmed) error = 'Street address is required';
        else if (trimmed.length < 5) error = 'Address must be at least 5 characters';
        break;
      case 'city':
        if (!trimmed) error = 'Town / City is required';
        break;
      case 'state':
        if (!trimmed) error = 'State is required';
        break;
      case 'pincode':
        if (!trimmed) error = 'PIN code is required';
        else if (!/^[1-9]\d{5}$/.test(trimmed)) error = 'Enter a valid 6-digit PIN code';
        break;
      default:
        break;
    }
    return error;
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));

    // Real-time error clearing
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
    if (serverError) setServerError(null);
  };

  const handleBlur = (e) => {
    const { name, value } = e.target;
    const error = validateField(name, value);
    if (error) {
      setErrors((prev) => ({ ...prev, [name]: error }));
    }
  };

  const validateAll = () => {
    const newErrors = {};
    ['fullName', 'mobile', 'addressLine', 'city', 'state', 'pincode'].forEach((field) => {
      const err = validateField(field, formData[field]);
      if (err) newErrors[field] = err;
    });

    if (formData.email) {
      const emailErr = validateField('email', formData.email);
      if (emailErr) newErrors.email = emailErr;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return; // Prevent duplicate submissions

    if (!validateAll()) {
      window.scrollTo({ top: 120, behavior: 'smooth' });
      return;
    }

    setIsSubmitting(true);
    setServerError(null);

    const payload = {
      customer: {
        fullName: formData.fullName.trim(),
        mobile: formData.mobile.trim(),
        email: formData.email.trim(),
        addressLine: formData.addressLine.trim(),
        city: formData.city.trim(),
        district: formData.district.trim(),
        state: formData.state.trim(),
        pincode: formData.pincode.trim(),
        deliveryNotes: formData.deliveryNotes.trim()
      },
      items: cartItems.map((item) => ({
        id: item.id,
        quantity: item.quantity
      })),
      paymentMethod
    };

    if (paymentMethod === 'razorpay') {
      try {
        const createOrderRes = await fetch(apiUrl('/api/orders/create-razorpay-order'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const rzpData = await parseApiResponse(createOrderRes, 'Failed to initialize payment with Razorpay.');
        if (!createOrderRes.ok || !rzpData.success) {
          throw new Error(rzpData.message || 'Failed to initialize payment with Razorpay.');
        }

        const isLoaded = await loadRazorpaySDK();
        if (!isLoaded || !window.Razorpay) {
          throw new Error('Unable to connect to Razorpay payment gateway. Please check your internet or choose Cash on Delivery.');
        }

        const options = {
          key: rzpData.keyId,
          amount: rzpData.amount,
          currency: rzpData.currency || 'INR',
          name: 'Thaniyam Treats',
          description: 'Authentic Traditional South Indian Foods & Millets',
          image: '/images/thaniyam-icon.png',
          order_id: rzpData.razorpayOrderId,
          prefill: {
            name: formData.fullName.trim(),
            contact: formData.mobile.trim(),
            email: formData.email.trim()
          },
          theme: {
            color: '#1b4332'
          },
          handler: async function (response) {
            try {
              setIsSubmitting(true);
              setServerError(null);

              const verifyRes = await fetch(apiUrl('/api/orders/verify-razorpay-payment'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  customer: payload.customer,
                  items: payload.items
                })
              });

              const verifyData = await parseApiResponse(verifyRes, 'Payment verification failed.');
              if (!verifyRes.ok || !verifyData.success) {
                throw new Error(verifyData.message || 'Payment verification failed.');
              }

              clearCart();
              onOrderSuccess(verifyData.order);
            } catch (verifyErr) {
              console.error('Razorpay verification error:', verifyErr);
              setServerError(verifyErr.message || 'Payment received but verification timed out. If money was deducted, contact support.');
              window.scrollTo({ top: 120, behavior: 'smooth' });
            } finally {
              setIsSubmitting(false);
            }
          },
          modal: {
            ondismiss: function () {
              setIsSubmitting(false);
            }
          }
        };

        const rzp = new window.Razorpay(options);
        rzp.on('payment.failed', function (resp) {
          setIsSubmitting(false);
          const errorMsg = resp.error?.description || 'Payment was unsuccessful or cancelled. You can retry or choose Cash on Delivery.';
          setServerError(errorMsg);
          window.scrollTo({ top: 120, behavior: 'smooth' });
        });
        rzp.open();

      } catch (err) {
        console.error('Razorpay checkout error:', err);
        setServerError(err.message || 'Unable to start online payment. Please try again or select Cash on Delivery.');
        setIsSubmitting(false);
        window.scrollTo({ top: 120, behavior: 'smooth' });
      }
    } else {
      // Cash on Delivery
      try {
        const res = await fetch(apiUrl('/api/orders'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const data = await parseApiResponse(res, `Unable to place order (status ${res.status}).`);
        if (!res.ok || !data.success) {
          throw new Error(data.message || `Server returned error (${res.status})`);
        }

        clearCart();
        onOrderSuccess(data.order);
      } catch (err) {
        console.error('Order placement error:', err);
        setServerError(err.message || 'Unable to place order. Please check your details and try again.');
        window.scrollTo({ top: 120, behavior: 'smooth' });
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="checkout-page">
      <div className="checkout-page-container">
        {/* Breadcrumb Navigation */}
        <nav className="breadcrumbs" aria-label="Breadcrumb navigation">
          <button className="breadcrumb-link" onClick={onNavigateHome}>Home</button>
          <ChevronRight size={14} className="breadcrumb-sep" />
          <button className="breadcrumb-link" onClick={() => onNavigateShop('all')}>Shop</button>
          <ChevronRight size={14} className="breadcrumb-sep" />
          <button className="breadcrumb-link" onClick={onNavigateCart}>Basket ({totalItems})</button>
          <ChevronRight size={14} className="breadcrumb-sep" />
          <span className="breadcrumb-current">Delivery Checkout</span>
        </nav>

        <header className="checkout-header">
          <h1 className="checkout-main-heading">Delivery & Order Review</h1>
          <p className="checkout-subheading">
            Enter your delivery details to place your traditional treats order.
          </p>
        </header>

        {/* Server-level error notice */}
        {serverError && (
          <div className="checkout-alert-error" role="alert">
            <AlertCircle size={20} className="alert-icon" />
            <div>
              <strong>Order Placement Failed</strong>
              <p>{serverError}</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="checkout-layout-grid">
            {/* Left Column: Delivery Details Form */}
            <div className="checkout-form-column">
              <div className="checkout-form-card">
                <div className="form-section-title-wrap">
                  <span className="form-step-number">1</span>
                  <div>
                    <h2 className="form-section-title">Customer Contact Details</h2>
                    <p className="form-section-subtitle">We will use this to confirm and track your shipment.</p>
                  </div>
                </div>

                <div className="form-row-grid">
                  {/* Full Name */}
                  <div className="form-group col-span-2">
                    <label htmlFor="fullName" className="form-label">
                      Full Name <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="fullName"
                      name="fullName"
                      className={`form-input ${errors.fullName ? 'input-error' : ''}`}
                      placeholder="e.g. Senthil Kumar"
                      value={formData.fullName}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      disabled={isSubmitting}
                      autoComplete="name"
                    />
                    {errors.fullName && <span className="field-error-msg">{errors.fullName}</span>}
                  </div>

                  {/* Mobile Number */}
                  <div className="form-group">
                    <label htmlFor="mobile" className="form-label">
                      Mobile Number (10 digits) <span className="req">*</span>
                    </label>
                    <div className="phone-input-wrap">
                      <span className="country-code">+91</span>
                      <input
                        type="tel"
                        id="mobile"
                        name="mobile"
                        maxLength="10"
                        className={`form-input phone-input ${errors.mobile ? 'input-error' : ''}`}
                        placeholder="9876543210"
                        value={formData.mobile}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        disabled={isSubmitting}
                        autoComplete="tel"
                      />
                    </div>
                    {errors.mobile && <span className="field-error-msg">{errors.mobile}</span>}
                  </div>

                  {/* Email (Optional) */}
                  <div className="form-group">
                    <label htmlFor="email" className="form-label">
                      Email Address <span className="opt">(Optional)</span>
                    </label>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      className={`form-input ${errors.email ? 'input-error' : ''}`}
                      placeholder="senthil@example.com"
                      value={formData.email}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      disabled={isSubmitting}
                      autoComplete="email"
                    />
                    {errors.email && <span className="field-error-msg">{errors.email}</span>}
                  </div>
                </div>

                {/* Section 2: Delivery Address */}
                <div className="form-section-title-wrap" style={{ marginTop: 32 }}>
                  <span className="form-step-number">2</span>
                  <div>
                    <h2 className="form-section-title">Delivery Address in India</h2>
                    <p className="form-section-subtitle">Where should we deliver your handcrafted treats?</p>
                  </div>
                </div>

                <div className="form-row-grid">
                  {/* Street Address */}
                  <div className="form-group col-span-2">
                    <label htmlFor="addressLine" className="form-label">
                      Door No., Building, Street Address <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="addressLine"
                      name="addressLine"
                      className={`form-input ${errors.addressLine ? 'input-error' : ''}`}
                      placeholder="e.g. 42, North Mada Street, Mylapore"
                      value={formData.addressLine}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      disabled={isSubmitting}
                      autoComplete="street-address"
                    />
                    {errors.addressLine && <span className="field-error-msg">{errors.addressLine}</span>}
                  </div>

                  {/* Town / City */}
                  <div className="form-group">
                    <label htmlFor="city" className="form-label">
                      Town / City <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="city"
                      name="city"
                      className={`form-input ${errors.city ? 'input-error' : ''}`}
                      placeholder="e.g. Coimbatore"
                      value={formData.city}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      disabled={isSubmitting}
                      autoComplete="address-level2"
                    />
                    {errors.city && <span className="field-error-msg">{errors.city}</span>}
                  </div>

                  {/* District */}
                  <div className="form-group">
                    <label htmlFor="district" className="form-label">
                      District <span className="opt">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      id="district"
                      name="district"
                      className="form-input"
                      placeholder="e.g. Coimbatore District"
                      value={formData.district}
                      onChange={handleChange}
                      disabled={isSubmitting}
                    />
                  </div>

                  {/* State */}
                  <div className="form-group">
                    <label htmlFor="state" className="form-label">
                      State <span className="req">*</span>
                    </label>
                    <select
                      id="state"
                      name="state"
                      className={`form-select ${errors.state ? 'input-error' : ''}`}
                      value={formData.state}
                      onChange={handleChange}
                      disabled={isSubmitting}
                      autoComplete="address-level1"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                    {errors.state && <span className="field-error-msg">{errors.state}</span>}
                  </div>

                  {/* PIN Code */}
                  <div className="form-group">
                    <label htmlFor="pincode" className="form-label">
                      6-Digit PIN Code <span className="req">*</span>
                    </label>
                    <input
                      type="text"
                      id="pincode"
                      name="pincode"
                      maxLength="6"
                      className={`form-input ${errors.pincode ? 'input-error' : ''}`}
                      placeholder="641001"
                      value={formData.pincode}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      disabled={isSubmitting}
                      autoComplete="postal-code"
                    />
                    {errors.pincode && <span className="field-error-msg">{errors.pincode}</span>}
                  </div>

                  {/* Delivery Instructions */}
                  <div className="form-group col-span-2">
                    <label htmlFor="deliveryNotes" className="form-label">
                      Delivery Instructions / Landmark <span className="opt">(Optional)</span>
                    </label>
                    <textarea
                      id="deliveryNotes"
                      name="deliveryNotes"
                      rows="2"
                      className="form-textarea"
                      placeholder="e.g. Near Vinayagar Temple, please call before delivery"
                      value={formData.deliveryNotes}
                      onChange={handleChange}
                      disabled={isSubmitting}
                    />
                  </div>
                </div>

                <div className="form-footer-action">
                  <button 
                    type="button" 
                    className="btn-back-to-cart"
                    onClick={onNavigateCart}
                    disabled={isSubmitting}
                  >
                    <ArrowLeft size={16} />
                    <span>Return to Basket</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: Order Review & Submit */}
            <div className="checkout-review-column">
              <div className="checkout-review-card">
                <h2 className="review-title">Review Order Items ({totalItems})</h2>

                {/* Items snapshot list */}
                <div className="review-items-list">
                  {cartItems.map((item) => (
                    <div key={item.id} className="review-item-row">
                      <div className="review-thumb">
                        <img src={item.image} alt={item.name} />
                        <span className="review-qty-badge">{item.quantity}</span>
                      </div>
                      <div className="review-info">
                        <h4 className="review-item-name">{item.name}</h4>
                        <span className="review-item-weight">{item.weight}</span>
                        <div className="review-price-calc">
                          <span>{item.quantity} × ₹{item.price}</span>
                        </div>
                      </div>
                      <span className="review-line-total">₹{item.price * item.quantity}</span>
                    </div>
                  ))}
                </div>

                {/* Totals Breakdown */}
                <div className="review-breakdown">
                  <div className="review-row">
                    <span>Items Subtotal</span>
                    <span className="bold">₹{cartSubtotal}</span>
                  </div>
                  <div className="review-row">
                    <span>Delivery Charges</span>
                    <span className="free-tag">To be confirmed at dispatch</span>
                  </div>
                  <div className="review-row total-highlight">
                    <span>Total Amount Payable</span>
                    <span className="total-price">₹{cartSubtotal}</span>
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div className="payment-options-group">
                  <div className="payment-options-title">
                    <CreditCard size={18} color="#1b4332" />
                    <strong>Select Payment Method</strong>
                  </div>

                  {/* 1. Online Payment via Razorpay */}
                  <label className={`payment-method-card ${paymentMethod === 'razorpay' ? 'active' : ''}`}>
                    <div className="payment-radio-wrap">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="razorpay"
                        checked={paymentMethod === 'razorpay'}
                        onChange={() => setPaymentMethod('razorpay')}
                      />
                    </div>
                    <div className="payment-method-info">
                      <div className="payment-method-header-row">
                        <span className="payment-method-name">Online Payment</span>
                        <span className="badge-payment-instant">
                          <Sparkles size={12} /> Instant & Secure
                        </span>
                      </div>
                      <p className="payment-method-desc">
                        UPI (GPay, PhonePe, Paytm, BHIM), Debit/Credit Cards & NetBanking via Razorpay.
                      </p>
                      <div className="payment-pills-row">
                        <span className="pay-pill">GPay</span>
                        <span className="pay-pill">PhonePe</span>
                        <span className="pay-pill">Paytm</span>
                        <span className="pay-pill">UPI</span>
                        <span className="pay-pill">Cards</span>
                        <span className="pay-pill">NetBanking</span>
                      </div>
                    </div>
                  </label>

                  {/* 2. Cash on Delivery (COD) */}
                  <label className={`payment-method-card ${paymentMethod === 'cod' ? 'active' : ''}`}>
                    <div className="payment-radio-wrap">
                      <input
                        type="radio"
                        name="paymentMethod"
                        value="cod"
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                      />
                    </div>
                    <div className="payment-method-info">
                      <div className="payment-method-header-row">
                        <span className="payment-method-name">Cash on Delivery (COD)</span>
                      </div>
                      <p className="payment-method-desc">
                        Pay cash or UPI upon doorstep delivery.
                      </p>
                    </div>
                  </label>
                </div>

                {/* Submit Order Button */}
                <button
                  type="submit"
                  className={`btn-primary btn-submit-order ${paymentMethod === 'razorpay' ? 'btn-razorpay' : 'btn-cod'}`}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={18} className="spinner" />
                      <span>{paymentMethod === 'razorpay' ? 'Connecting to Razorpay...' : 'Placing Order...'}</span>
                    </>
                  ) : paymentMethod === 'razorpay' ? (
                    <>
                      <Lock size={18} />
                      <span>Pay Securely via Razorpay • ₹{cartSubtotal}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={18} />
                      <span>Confirm Cash on Delivery • ₹{cartSubtotal}</span>
                    </>
                  )}
                </button>

                <p className="submit-disclaimer">
                  By placing this order, you confirm your delivery details are accurate.
                </p>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

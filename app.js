// ============================================================
// EstoquePro - Sistema de Gerenciamento de Estoque
// ============================================================

import * as authService from './src/auth.js';
import * as dbService from './src/db.js';
import { supabaseClient } from './src/supabase.js';

class InventoryApp {
  constructor() {
    this.STORAGE_KEYS = {
      PRODUCTS: 'estoquepro_products',
      SALES: 'estoquepro_sales',
      RENTAL_PRODUCTS: 'estoquepro_rental_products',
      RENTAL_LOSSES: 'estoquepro_rental_losses',
      RENTALS: 'estoquepro_rentals',
      LOANS: 'estoquepro_loans',
      WATCHLIST: 'estoquepro_watchlist',
      PROJECTS: 'estoquepro_projects',
      SERVER_URL: 'estoquepro_server_url',
      AUTH_TOKEN: 'estoquepro_auth_token',
      USER: 'estoquepro_user'
    };

    this.products = [];
    this.sales = [];
    this.rentalProducts = [];
    this.rentalLosses = [];
    this.rentals = [];
    this.loans = [];
    this.watchlist = [];
    this.projects = [];
    this.selectedProjectId = null;
    this.projectTaskFilter = 'all';
    this.taskImageTarget = null;
    this.pendingTaskDraftImages = { task: [], pending: [] };
    this.imagePreviewState = null;
    this.charts = {};
    this.currentSection = 'dashboard';
    this.deleteTargetId = null;
    this.refundTargetId = null;
    this.closeRentalTargetId = null;
    this.loanPaymentTargetId = null;
    this.loanIncreaseTargetId = null;

    // Server & Auth State
    this.serverUrl = localStorage.getItem(this.STORAGE_KEYS.SERVER_URL) || '';
    this.authToken = localStorage.getItem(this.STORAGE_KEYS.AUTH_TOKEN) || null;
    this.currentUser = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.USER)) || null;
    this.isServerOnline = false;

    this.init();
  }

  // ============ INITIALIZATION ============

  init() {
    this.loadData();
    this.bindEvents();
    this.setCurrentDate();
    this.initNavigation();
    this.initAuthAndServer();
    this.renderCurrentSection();
  }

  setCurrentDate() {
    const el = document.getElementById('current-date');
    if (el) {
      const now = new Date();
      el.textContent = now.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
        year: 'numeric'
      });
    }
  }

  bindEvents() {
    // Navigation
    document.querySelectorAll('.nav-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const target = item.getAttribute('data-target');
        if (target) {
          this.navigateTo(target.replace('-section', ''));
        }
      });
    });

    // Global Search (debounced)
    const searchInput = document.getElementById('global-search');
    if (searchInput) {
      let searchTimeout;
      searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
          this.handleSearch(e.target.value.trim());
        }, 300);
      });
    }

    // Product Modal
    const btnNewProduct = document.getElementById('btn-new-product');
    if (btnNewProduct) {
      btnNewProduct.addEventListener('click', () => this.openProductModal());
    }

    const productForm = document.getElementById('product-form');
    if (productForm) {
      productForm.addEventListener('submit', (e) => this.handleProductSubmit(e));
    }

    // Close product modal
    document.getElementById('btn-close-product-modal')?.addEventListener('click', () => this.closeModal('product-modal'));
    document.getElementById('btn-cancel-product')?.addEventListener('click', () => this.closeModal('product-modal'));

    // Delete modal
    document.getElementById('btn-close-delete-modal')?.addEventListener('click', () => this.closeModal('delete-modal'));
    document.getElementById('btn-cancel-delete')?.addEventListener('click', () => this.closeModal('delete-modal'));
    document.getElementById('btn-confirm-delete')?.addEventListener('click', () => this.executeDelete());

    // Clear all modal
    document.getElementById('btn-clear-all')?.addEventListener('click', () => this.openClearModal());
    document.getElementById('btn-close-clear-modal')?.addEventListener('click', () => this.closeModal('clear-modal'));
    document.getElementById('btn-cancel-clear')?.addEventListener('click', () => this.closeModal('clear-modal'));
    document.getElementById('btn-confirm-clear')?.addEventListener('click', () => this.executeClearAll());

    // Access data modal
    document.getElementById('btn-close-access-modal')?.addEventListener('click', () => this.closeModal('access-data-modal'));
    document.getElementById('btn-close-access-modal-ok')?.addEventListener('click', () => this.closeModal('access-data-modal'));
    document.getElementById('btn-copy-access-data')?.addEventListener('click', () => this.copyAccessDataToClipboard());

    // Refund modal
    document.getElementById('btn-close-refund-modal')?.addEventListener('click', () => this.closeModal('refund-modal'));
    document.getElementById('btn-cancel-refund')?.addEventListener('click', () => this.closeModal('refund-modal'));
    document.getElementById('btn-confirm-refund')?.addEventListener('click', () => this.executeRefund());

    // Products table delegation
    const productsTableBody = document.getElementById('products-table-body');
    if (productsTableBody) {
      productsTableBody.addEventListener('click', (e) => {
        const editBtn = e.target.closest('.btn-edit');
        const deleteBtn = e.target.closest('.btn-delete');
        const accessBtn = e.target.closest('.btn-view-access-data');
        const lostBtn = e.target.closest('.btn-mark-product-lost');
        if (editBtn) this.openProductModal(editBtn.dataset.id);
        if (deleteBtn) this.openDeleteModal(deleteBtn.dataset.id);
        if (accessBtn) this.openAccessDataModal(accessBtn.dataset.id);
        if (lostBtn) this.markProductLost(lostBtn.dataset.id);
      });
    }

    // Sales table delegation
    const salesTableBody = document.getElementById('sales-table-body');
    if (salesTableBody) {
      salesTableBody.addEventListener('click', (e) => {
        const refundBtn = e.target.closest('.btn-refund');
        const accessBtn = e.target.closest('.btn-view-sale-access');
        const deleteBtn = e.target.closest('.btn-delete-sale');
        if (deleteBtn) this.deleteSale(deleteBtn.dataset.id);
        if (refundBtn) this.openRefundModal(refundBtn.dataset.id);
        if (accessBtn) this.openSaleAccessModal(accessBtn.dataset.id);
      });
    }

    // Filters
    document.getElementById('category-filter')?.addEventListener('change', () => this.renderProductsTable());
    document.getElementById('sort-products')?.addEventListener('change', () => this.renderProductsTable());
    document.getElementById('watchlist-purpose-filter')?.addEventListener('change', () => this.renderWatchlistTable());
    document.getElementById('watchlist-status-filter')?.addEventListener('change', () => this.renderWatchlistTable());
    document.getElementById('watchlist-sort')?.addEventListener('change', () => this.renderWatchlistTable());

    // Watchlist Modal
    document.getElementById('btn-new-watchlist-item')?.addEventListener('click', () => this.openWatchlistModal());
    document.getElementById('btn-close-watchlist-modal')?.addEventListener('click', () => this.closeModal('watchlist-modal'));
    document.getElementById('btn-cancel-watchlist')?.addEventListener('click', () => this.closeModal('watchlist-modal'));
    document.getElementById('watchlist-form')?.addEventListener('submit', (e) => this.handleWatchlistSubmit(e));

    const watchlistTableBody = document.getElementById('watchlist-table-body');
    if (watchlistTableBody) {
      watchlistTableBody.addEventListener('click', (e) => {
        const editBtn = e.target.closest('.btn-edit-watchlist');
        const deleteBtn = e.target.closest('.btn-delete-watchlist');
        const stockBtn = e.target.closest('.btn-move-watchlist-to-stock');
        if (editBtn) this.openWatchlistModal(editBtn.dataset.id);
        if (deleteBtn) this.deleteWatchlistItem(deleteBtn.dataset.id);
        if (stockBtn) this.moveWatchlistItemToStock(stockBtn.dataset.id);
      });
    }

    // Projects Filters & Modal
    document.getElementById('projects-status-filter')?.addEventListener('change', () => this.renderProjectsSection());
    document.getElementById('projects-priority-filter')?.addEventListener('change', () => this.renderProjectsSection());
    document.getElementById('projects-sort')?.addEventListener('change', () => this.renderProjectsSection());
    document.getElementById('btn-new-project')?.addEventListener('click', () => this.openProjectModal());
    document.getElementById('btn-close-project-modal')?.addEventListener('click', () => this.closeModal('project-modal'));
    document.getElementById('btn-cancel-project')?.addEventListener('click', () => this.closeModal('project-modal'));
    document.getElementById('project-form')?.addEventListener('submit', (e) => this.handleProjectSubmit(e));

    // Project Task Image Picker & Preview Modal
    document.getElementById('project-task-image-input')?.addEventListener('change', (e) => this.handleTaskImageInputChange(e));
    document.getElementById('btn-close-project-image-modal')?.addEventListener('click', () => this.closeModal('project-image-modal'));
    document.getElementById('btn-prev-project-image')?.addEventListener('click', () => this.navigateProjectImageModal(-1));
    document.getElementById('btn-next-project-image')?.addEventListener('click', () => this.navigateProjectImageModal(1));
    document.getElementById('btn-delete-project-image-modal')?.addEventListener('click', () => this.deleteCurrentPreviewImage());

    document.addEventListener('keydown', (e) => {
      const modal = document.getElementById('project-image-modal');
      if (!modal || modal.classList.contains('hidden')) return;
      if (e.key === 'Escape') this.closeModal('project-image-modal');
      if (e.key === 'ArrowLeft') this.navigateProjectImageModal(-1);
      if (e.key === 'ArrowRight') this.navigateProjectImageModal(1);
    });

    // Projects List Delegation
    document.getElementById('projects-list')?.addEventListener('click', (e) => {
      const card = e.target.closest('.project-card');
      if (card) {
        if (this.selectedProjectId !== card.dataset.id) {
          this.pendingTaskDraftImages = { task: [], pending: [] };
        }
        this.selectedProjectId = card.dataset.id;
        this.projectTaskFilter = 'all';
        this.renderProjectsSection();
      }
    });

    // Project Detail Panel Delegation
    const projectDetailPanel = document.getElementById('project-detail-panel');
    if (projectDetailPanel) {
      projectDetailPanel.addEventListener('click', (e) => {
        const newProjectBtn = e.target.closest('.btn-empty-new-project');
        if (newProjectBtn) return this.openProjectModal();

        const editProjectBtn = e.target.closest('.btn-edit-project');
        if (editProjectBtn) return this.openProjectModal(editProjectBtn.dataset.id);

        const deleteProjectBtn = e.target.closest('.btn-delete-project');
        if (deleteProjectBtn) return this.deleteProject(deleteProjectBtn.dataset.id);

        const tabBtn = e.target.closest('.project-task-tab');
        if (tabBtn) {
          this.projectTaskFilter = tabBtn.dataset.filter || 'all';
          return this.renderProjectDetail(this.projects.find(p => p.id === this.selectedProjectId));
        }

        const toggleTaskBtn = e.target.closest('.btn-toggle-project-task');
        if (toggleTaskBtn) return this.toggleProjectTask(toggleTaskBtn.dataset.projectId, toggleTaskBtn.dataset.taskId);

        const editTaskBtn = e.target.closest('.btn-edit-project-task');
        if (editTaskBtn) return this.editProjectTask(editTaskBtn.dataset.projectId, editTaskBtn.dataset.taskId);

        const deleteTaskBtn = e.target.closest('.btn-delete-project-task');
        if (deleteTaskBtn) return this.deleteProjectTask(deleteTaskBtn.dataset.projectId, deleteTaskBtn.dataset.taskId);

        const attachTaskBtn = e.target.closest('.btn-attach-task-image');
        if (attachTaskBtn) {
          return this.openTaskImagePicker({
            mode: 'task',
            projectId: attachTaskBtn.dataset.projectId,
            taskId: attachTaskBtn.dataset.taskId
          });
        }

        const attachDraftBtn = e.target.closest('.btn-attach-draft-image');
        if (attachDraftBtn) {
          return this.openTaskImagePicker({
            mode: 'draft',
            formKey: attachDraftBtn.dataset.formKey
          });
        }

        const removeDraftImgBtn = e.target.closest('.btn-remove-draft-image');
        if (removeDraftImgBtn) {
          return this.removeDraftTaskImage(removeDraftImgBtn.dataset.formKey, removeDraftImgBtn.dataset.imageId);
        }

        const removeTaskImgBtn = e.target.closest('.btn-remove-task-image');
        if (removeTaskImgBtn) {
          e.stopPropagation();
          return this.deleteTaskImage(
            removeTaskImgBtn.dataset.projectId,
            removeTaskImgBtn.dataset.taskId,
            removeTaskImgBtn.dataset.imageId
          );
        }

        const openImgBtn = e.target.closest('.btn-open-task-image');
        if (openImgBtn) {
          return this.openProjectImageModal(
            openImgBtn.dataset.projectId,
            openImgBtn.dataset.taskId,
            parseInt(openImgBtn.dataset.imageIndex, 10) || 0
          );
        }

        const saveNotesBtn = e.target.closest('#btn-save-project-notes');
        if (saveNotesBtn) return this.saveProjectRemainingNotes(saveNotesBtn.dataset.projectId, true);
      });

      projectDetailPanel.addEventListener('submit', (e) => {
        if (e.target.id === 'project-task-form') {
          this.handleAddProjectTask(e, 'project-task-input', 'Tarefa adicionada ao projeto!', 'task');
        } else if (e.target.id === 'project-pending-form') {
          this.handleAddProjectTask(e, 'project-pending-input', 'Pendência adicionada em "O que ainda falta fazer"!', 'pending');
        }
      });

      projectDetailPanel.addEventListener('paste', (e) => {
        const targetId = e.target?.id;
        if (targetId !== 'project-task-input' && targetId !== 'project-pending-input') return;
        const items = Array.from(e.clipboardData?.items || []);
        const imageFiles = items
          .filter(item => item.type && item.type.startsWith('image/'))
          .map(item => item.getAsFile())
          .filter(Boolean);
        if (imageFiles.length === 0) return;
        e.preventDefault();
        const formKey = targetId === 'project-pending-input' ? 'pending' : 'task';
        this.processTaskImageFiles(imageFiles, { mode: 'draft', formKey });
      });

      projectDetailPanel.addEventListener('change', (e) => {
        if (e.target.id === 'project-detail-status') {
          this.updateProjectStatus(e.target.dataset.id, e.target.value);
        }
      });

      projectDetailPanel.addEventListener('focusout', (e) => {
        if (e.target.id === 'project-remaining-notes') {
          this.saveProjectRemainingNotes(e.target.dataset.projectId, false);
        }
      });
    }

    // Sale form
    const saleForm = document.getElementById('new-sale-form');
    if (saleForm) {
      saleForm.addEventListener('submit', (e) => this.handleSaleSubmit(e));
    }

    // Sale real-time calculation
    ['sale-product', 'sale-quantity', 'sale-discount', 'sale-tax-rate'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.updateSalePreview());
      document.getElementById(id)?.addEventListener('change', () => this.updateSalePreview());
    });

    // Auto-fill tax rate on product selection change
    document.getElementById('sale-product')?.addEventListener('change', (e) => {
      const p = this.products.find(x => x.id === e.target.value);
      const taxInput = document.getElementById('sale-tax-rate');
      if (p && taxInput) {
        taxInput.value = p.taxRate || 0;
        this.updateSalePreview();
      }
    });

    // Export / Import Data (Salvar/Carregar do PC)
    const handleExport = () => this.exportDataToFile();
    document.getElementById('btn-export-data')?.addEventListener('click', handleExport);
    document.getElementById('btn-export-sidebar')?.addEventListener('click', handleExport);

    const handleImportClick = () => document.getElementById('file-import-input')?.click();
    document.getElementById('btn-import-data')?.addEventListener('click', handleImportClick);
    document.getElementById('btn-import-sidebar')?.addEventListener('click', handleImportClick);

    document.getElementById('file-import-input')?.addEventListener('change', (e) => this.importDataFromFile(e));

    // Report filter
    const reportForm = document.getElementById('report-filter-form');
    if (reportForm) {
      reportForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.renderReports();
      });
    }

    // Rental Product Modal
    document.getElementById('btn-new-rental-product')?.addEventListener('click', () => this.openRentalProductModal());
    document.getElementById('btn-close-rental-product-modal')?.addEventListener('click', () => this.closeModal('rental-product-modal'));
    document.getElementById('btn-cancel-rental-product')?.addEventListener('click', () => this.closeModal('rental-product-modal'));
    document.getElementById('rental-product-form')?.addEventListener('submit', (e) => this.handleRentalProductSubmit(e));

    // Rental Modal
    document.getElementById('btn-new-rental')?.addEventListener('click', () => this.openRentalModal());
    document.getElementById('btn-close-rental-modal')?.addEventListener('click', () => this.closeModal('rental-modal'));
    document.getElementById('btn-cancel-rental')?.addEventListener('click', () => this.closeModal('rental-modal'));
    document.getElementById('rental-form')?.addEventListener('submit', (e) => this.handleRentalSubmit(e));

    // Close Rental Modal
    document.getElementById('btn-close-close-rental-modal')?.addEventListener('click', () => this.closeModal('close-rental-modal'));
    document.getElementById('btn-cancel-close-rental')?.addEventListener('click', () => this.closeModal('close-rental-modal'));
    document.getElementById('btn-confirm-close-rental')?.addEventListener('click', () => this.executeCloseRental());

    // Rental form calculations
    ['rental-product-select', 'rental-duration', 'rental-duration-unit', 'rental-start-date'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.updateRentalPreview());
      document.getElementById(id)?.addEventListener('change', () => this.updateRentalPreview());
    });

    // Rental status filter
    document.getElementById('rental-status-filter')?.addEventListener('change', () => this.renderRentalsTable());

    // Rental products table delegation
    const rentalProductsTableBody = document.getElementById('rental-products-table-body');
    if (rentalProductsTableBody) {
      rentalProductsTableBody.addEventListener('click', (e) => {
        const lostBtn = e.target.closest('.btn-mark-rental-product-lost');
        if (lostBtn) this.markRentalProductLost(lostBtn.dataset.id);
        const editBtn = e.target.closest('.btn-edit-rental-product');
        const deleteBtn = e.target.closest('.btn-delete-rental-product');
        const accessBtn = e.target.closest('.btn-view-rental-product-access');
        if (editBtn) this.openRentalProductModal(editBtn.dataset.id);
        if (deleteBtn) this.deleteRentalProduct(deleteBtn.dataset.id);
        if (accessBtn) this.openRentalProductAccessModal(accessBtn.dataset.id);
      });
    }

    // Rentals table delegation
    document.getElementById('rental-losses-table-body')?.addEventListener('click', e => {
      const button = e.target.closest('.btn-delete-rental');
      if (button) this.deleteRental(button.dataset.id);
      const access = e.target.closest('.btn-view-rental-access');
      if (access) this.openRentalAccessModal(access.dataset.id);
    });
    const rentalsTableBody = document.getElementById('rentals-table-body');
    if (rentalsTableBody) {
      rentalsTableBody.addEventListener('click', (e) => {
        const closeBtn = e.target.closest('.btn-close-rental');
        const accessBtn = e.target.closest('.btn-view-rental-access');
        const deleteBtn = e.target.closest('.btn-delete-rental');
        if (closeBtn) this.openCloseRentalModal(closeBtn.dataset.id);
        if (accessBtn) this.openRentalAccessModal(accessBtn.dataset.id);
        if (deleteBtn) this.deleteRental(deleteBtn.dataset.id);
      });
    }

    // Loans Form & Preview
    document.getElementById('new-loan-form')?.addEventListener('submit', (e) => this.handleLoanSubmit(e));
    ['loan-amount', 'loan-interest-rate'].forEach(id => {
      document.getElementById(id)?.addEventListener('input', () => this.updateLoanPreview());
      document.getElementById(id)?.addEventListener('change', () => this.updateLoanPreview());
    });

    // Loan Payment Modal
    document.getElementById('btn-close-loan-payment-modal')?.addEventListener('click', () => this.closeModal('loan-payment-modal'));
    document.getElementById('btn-cancel-loan-payment')?.addEventListener('click', () => this.closeModal('loan-payment-modal'));
    document.getElementById('loan-payment-form')?.addEventListener('submit', (e) => this.handleLoanPaymentSubmit(e));

    // Loan Debt Increase Modal
    document.getElementById('btn-close-loan-increase-modal')?.addEventListener('click', () => this.closeModal('loan-increase-modal'));
    document.getElementById('btn-cancel-loan-increase')?.addEventListener('click', () => this.closeModal('loan-increase-modal'));
    document.getElementById('loan-increase-form')?.addEventListener('submit', (e) => this.handleLoanIncreaseSubmit(e));

    document.getElementById('loan-status-filter').addEventListener('change', () => this.renderLoansTable());

    // Loans table delegation
    const loansTableBody = document.getElementById('loans-table-body');
    if (loansTableBody) {
      loansTableBody.addEventListener('click', (e) => {
        const payBtn = e.target.closest('.btn-pay-loan');
        const increaseBtn = e.target.closest('.btn-increase-loan');
        const deleteBtn = e.target.closest('.btn-delete-loan');
        if (payBtn) this.openLoanPaymentModal(payBtn.dataset.id);
        if (increaseBtn) this.openLoanIncreaseModal(increaseBtn.dataset.id);
        if (deleteBtn) this.deleteLoan(deleteBtn.dataset.id);
        const unpaidBtn = e.target.closest('.btn-mark-loan-uncollectible');
        if (unpaidBtn) {
          const loan = this.loans.find(item => item.id === unpaidBtn.dataset.id);
          if (loan && confirm(`Marcar a dívida de ${loan.borrower} como não paga? O saldo ficará registrado como não recuperado.`)) {
            loan.status = 'uncollectible';
            loan.uncollectibleAt = new Date().toISOString();
            this.saveData();
            this.renderLoansTable();
            this.showToast('Dívida marcada como não paga.', 'warning');
          }
        }
      });
    }

    // Loan payments history delegation (for deleting a specific payment)
    const loanHistoryList = document.getElementById('loan-payments-history-list');
    if (loanHistoryList) {
      loanHistoryList.addEventListener('click', (e) => {
        const delPayBtn = e.target.closest('.btn-delete-payment');
        if (delPayBtn) {
          const loanId = delPayBtn.dataset.loanId;
          const payId = delPayBtn.dataset.paymentId;
          this.deleteLoanPayment(loanId, payId);
        }
      });
    }

    // Auth Tabs Switching
    document.getElementById('tab-login')?.addEventListener('click', () => this.switchAuthTab('login'));
    document.getElementById('tab-register')?.addEventListener('click', () => this.switchAuthTab('register'));

    // Auth Forms Submit
    document.getElementById('login-form')?.addEventListener('submit', (e) => this.handleLogin(e));
    document.getElementById('register-form')?.addEventListener('submit', (e) => this.handleRegister(e));

    // Continue Offline
    document.getElementById('btn-continue-offline')?.addEventListener('click', () => {
      document.getElementById('auth-overlay')?.classList.add('hidden');
      this.showToast('Modo offline local ativo. Os dados serão salvos no navegador.', 'warning');
    });

    // Logout
    document.getElementById('btn-logout')?.addEventListener('click', () => this.handleLogout());

    // Server Config Modal
    const openServerModal = () => this.openServerConfigModal();
    document.getElementById('btn-open-server-config')?.addEventListener('click', openServerModal);
    document.getElementById('btn-auth-config-server')?.addEventListener('click', openServerModal);
    document.getElementById('btn-close-server-config-modal')?.addEventListener('click', () => this.closeModal('server-config-modal'));
    document.getElementById('btn-test-server-connection')?.addEventListener('click', () => this.testServerConnection());
    document.getElementById('btn-save-server-config')?.addEventListener('click', () => this.saveServerConfig());

    // Click on modal overlay to close
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) this.closeModal(overlay.id);
      });
    });
  }

  initNavigation() {
    const hash = window.location.hash.substring(1);
    if (hash) {
      this.navigateTo(hash);
    } else {
      this.navigateTo('dashboard');
    }
  }

  // ============ NAVIGATION ============

  navigateTo(sectionId) {
    this.currentSection = sectionId;
    window.location.hash = sectionId;

    // Update nav active state
    document.querySelectorAll('.nav-item').forEach(item => {
      const target = item.getAttribute('data-target');
      if (target === sectionId + '-section') {
        item.classList.add('active');
      } else {
        item.classList.remove('active');
      }
    });

    // Show/hide sections
    document.querySelectorAll('.content-section').forEach(section => {
      section.classList.remove('active');
      section.classList.add('hidden');
    });

    const activeSection = document.getElementById(sectionId + '-section');
    if (activeSection) {
      activeSection.classList.remove('hidden');
      activeSection.classList.add('active');
    }

    // Update header title
    const titles = {
      dashboard: 'Dashboard',
      products: 'Produtos',
      sales: 'Vendas',
      reports: 'Relatórios',
      rental: 'Aluguel',
      loans: 'Empréstimos',
      watchlist: 'Lista de Observação',
      projects: 'Projetos'
    };
    const titleEl = document.getElementById('section-title');
    if (titleEl) titleEl.textContent = titles[sectionId] || 'Dashboard';

    this.renderCurrentSection();
  }

  renderCurrentSection() {
    switch (this.currentSection) {
      case 'dashboard':
        this.renderDashboard();
        break;
      case 'products':
        this.renderProductsTable();
        break;
      case 'watchlist':
        this.renderWatchlistTable();
        break;
      case 'sales':
        this.renderSalesSection();
        break;
      case 'reports':
        this.renderReports();
        break;
      case 'rental':
        this.renderRentalSection();
        break;
      case 'loans':
        this.renderLoansSection();
        break;
      case 'projects':
        this.renderProjectsSection();
        break;
    }
    this.refreshIcons();
  }

  // ============ DATA MANAGEMENT ============

  loadData() {
    try {
      this.products = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.PRODUCTS)) || [];
      this.sales = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.SALES)) || [];
      this.rentalProducts = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.RENTAL_PRODUCTS)) || [];
      this.rentals = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.RENTALS)) || [];
      this.loadRentalLosses(JSON.parse(localStorage.getItem(this.STORAGE_KEYS.RENTAL_LOSSES)));
      this.loans = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.LOANS)) || [];
      this.watchlist = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.WATCHLIST)) || [];
      this.projects = JSON.parse(localStorage.getItem(this.STORAGE_KEYS.PROJECTS)) || [];
    } catch {
      this.products = [];
      this.sales = [];
      this.rentalProducts = [];
      this.rentalLosses = [];
      this.rentals = [];
      this.loans = [];
      this.watchlist = [];
      this.projects = [];
    }
  }

  saveData(syncToServer = true) {
    try {
      localStorage.setItem(this.STORAGE_KEYS.PRODUCTS, JSON.stringify(this.products));
      localStorage.setItem(this.STORAGE_KEYS.SALES, JSON.stringify(this.sales));
      localStorage.setItem(this.STORAGE_KEYS.RENTAL_PRODUCTS, JSON.stringify(this.rentalProducts));
      localStorage.setItem(this.STORAGE_KEYS.RENTAL_LOSSES, JSON.stringify(this.rentalLosses));
      localStorage.setItem(this.STORAGE_KEYS.RENTALS, JSON.stringify(this.rentals));
      localStorage.setItem(this.STORAGE_KEYS.LOANS, JSON.stringify(this.loans));
      localStorage.setItem(this.STORAGE_KEYS.WATCHLIST, JSON.stringify(this.watchlist));
      localStorage.setItem(this.STORAGE_KEYS.PROJECTS, JSON.stringify(this.projects));
    } catch (err) {
      console.warn('[storage] Erro ao salvar dados localmente:', err);
      this.showToast('Espaço local cheio! Remova algumas imagens antigas ou salve um backup.', 'error');
      return false;
    }

    if (syncToServer) {
      this.syncDataToServer();
    }
    return true;
  }

  // ============ AUTHENTICATION & SERVER SYNC ============

  switchAuthTab(tab) {
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const formLogin = document.getElementById('login-form');
    const formRegister = document.getElementById('register-form');

    this.setAuthAlert('');

    if (tab === 'login') {
      tabLogin?.classList.add('active');
      tabRegister?.classList.remove('active');
      formLogin?.classList.remove('hidden');
      formRegister?.classList.add('hidden');
    } else {
      tabRegister?.classList.add('active');
      tabLogin?.classList.remove('active');
      formRegister?.classList.remove('hidden');
      formLogin?.classList.add('hidden');
    }
    this.refreshIcons();
  }

  setAuthAlert(message, type = 'error') {
    const alertEl = document.getElementById('auth-alert');
    if (!alertEl) return;
    if (!message) {
      alertEl.classList.add('hidden');
      alertEl.innerHTML = '';
      return;
    }
    alertEl.className = `auth-alert ${type}`;
    alertEl.innerHTML = `<i data-lucide="${type === 'error' ? 'alert-circle' : 'check-circle'}"></i><span>${message}</span>`;
    alertEl.classList.remove('hidden');
    this.refreshIcons();
  }

  async initAuthAndServer() {
    this.updateAuthUI();

    try {
      const user = await authService.getCurrentUser();
      if (user) {
        this.currentUser = user;
        this.updateAuthUI();
        document.getElementById('auth-overlay')?.classList.add('hidden');
        await this.fetchDataFromServer();
      } else {
        document.getElementById('auth-overlay')?.classList.remove('hidden');
      }
    } catch (e) {
      console.warn('[Supabase] Erro ao verificar sessão:', e);
      document.getElementById('auth-overlay')?.classList.remove('hidden');
    }

    this.refreshIcons();
  }

  updateAuthUI() {
    const usernameEl = document.getElementById('current-username');
    if (usernameEl) {
      usernameEl.textContent = this.currentUser?.username || 'Modo Local';
    }
  }

  openServerConfigModal() {
    const resultDiv = document.getElementById('server-test-result');
    if (resultDiv) {
      resultDiv.style.display = 'none';
      resultDiv.innerHTML = '';
    }
    const modal = document.getElementById('server-config-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  async testServerConnection() {
    const resultDiv = document.getElementById('server-test-result');
    if (!resultDiv) return;

    resultDiv.style.display = 'block';
    resultDiv.style.color = 'var(--accent-amber)';
    resultDiv.textContent = 'Testando conexão com o Supabase...';

    try {
      const { data, error } = await supabaseClient.from('user_data').select('count', { count: 'exact', head: true });
      if (error && error.code !== 'PGRST116') {
        throw new Error(error.message);
      }
      resultDiv.style.color = 'var(--accent-emerald)';
      resultDiv.innerHTML = '✅ <strong>Conexão com Supabase realizada com sucesso!</strong>';
      return true;
    } catch (err) {
      resultDiv.style.color = 'var(--accent-rose)';
      resultDiv.innerHTML = `❌ <strong>Erro ao conectar:</strong> ${err.message}`;
      return false;
    }
  }

  saveServerConfig() {
    this.closeModal('server-config-modal');
  }

  async handleLogin(e) {
    e.preventDefault();
    this.setAuthAlert('');

    const usernameInput = document.getElementById('login-username');
    const passwordInput = document.getElementById('login-password');
    const submitBtn = document.getElementById('btn-submit-login');

    const username = usernameInput?.value.trim();
    const password = passwordInput?.value;

    if (!username || !password) {
      this.setAuthAlert('Preencha o usuário e a senha.', 'error');
      return this.showToast('Preencha o usuário e a senha.', 'error');
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Entrando...</span>';
    }

    try {
      const { user, error } = await authService.signIn(username, password);

      if (error) {
        throw new Error(error);
      }

      this.currentUser = user;
      localStorage.setItem(this.STORAGE_KEYS.USER, JSON.stringify(this.currentUser));

      this.updateAuthUI();
      document.getElementById('auth-overlay')?.classList.add('hidden');
      this.showToast(`Bem-vindo, ${user.username}!`, 'success');

      await this.fetchDataFromServer();
      this.renderCurrentSection();
    } catch (err) {
      this.setAuthAlert(err.message, 'error');
      this.showToast(err.message, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i data-lucide="log-in"></i><span>Entrar no Sistema</span>';
        this.refreshIcons();
      }
    }
  }

  async handleRegister(e) {
    e.preventDefault();
    this.setAuthAlert('');

    const usernameInput = document.getElementById('register-username');
    const passwordInput = document.getElementById('register-password');
    const confirmInput = document.getElementById('register-password-confirm');
    const submitBtn = document.getElementById('btn-submit-register');

    const username = usernameInput?.value.trim();
    const password = passwordInput?.value;
    const confirm = confirmInput?.value;

    if (!username || !password) {
      this.setAuthAlert('Preencha todos os campos.', 'error');
      return this.showToast('Preencha todos os campos.', 'error');
    }

    if (password.length < 6) {
      this.setAuthAlert('A senha deve ter no mínimo 6 caracteres.', 'error');
      return this.showToast('A senha deve ter no mínimo 6 caracteres.', 'error');
    }

    if (password !== confirm) {
      this.setAuthAlert('As senhas digitadas não coincidem.', 'error');
      return this.showToast('As senhas digitadas não coincidem.', 'error');
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerHTML = '<span>Criando conta...</span>';
    }

    try {
      const { user, error } = await authService.signUp(username, password);

      if (error) {
        throw new Error(error);
      }

      this.currentUser = user;
      localStorage.setItem(this.STORAGE_KEYS.USER, JSON.stringify(this.currentUser));

      this.updateAuthUI();
      document.getElementById('auth-overlay')?.classList.add('hidden');
      this.showToast('Conta criada com sucesso no Supabase!', 'success');

      // Envia os dados locais existentes para a nova conta no banco
      await this.syncDataToServer();
      this.renderCurrentSection();
    } catch (err) {
      this.setAuthAlert(err.message, 'error');
      this.showToast(err.message, 'error');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = '<i data-lucide="check-circle"></i><span>Criar Conta e Acessar</span>';
        this.refreshIcons();
      }
    }
  }

  async handleLogout() {
    if (!confirm('Deseja realmente sair da sua conta?')) return;

    try {
      await authService.signOut();
    } catch (e) {
      console.warn('Erro no signOut do Supabase:', e);
    }

    this.currentUser = null;
    localStorage.removeItem(this.STORAGE_KEYS.USER);

    this.updateAuthUI();
    document.getElementById('auth-overlay')?.classList.remove('hidden');
    this.switchAuthTab('login');
    this.showToast('Você saiu da sua conta.', 'info');
  }

  async fetchDataFromServer() {
    if (!this.currentUser?.id) return;

    try {
      const data = await dbService.fetchData();
      if (data) {
        this.products = Array.isArray(data.products) ? data.products : [];
        this.sales = Array.isArray(data.sales) ? data.sales : [];
        this.rentalProducts = Array.isArray(data.rentalProducts) ? data.rentalProducts : [];
        this.rentals = Array.isArray(data.rentals) ? data.rentals : [];
        this.loadRentalLosses(data.rentalLosses);
        this.loans = Array.isArray(data.loans) ? data.loans : [];
        this.watchlist = Array.isArray(data.watchlist) ? data.watchlist : [];
        this.projects = Array.isArray(data.projects) ? data.projects : [];

        this.saveData(false); // Salva no cache local sem disparar sync novamente
        this.renderCurrentSection();
      }
    } catch (e) {
      console.warn('[Supabase] Não foi possível carregar dados do banco:', e);
    }
  }

  async syncDataToServer() {
    if (!this.currentUser?.id) return;

    try {
      await dbService.syncData(this.currentUser.id, {
        products: this.products,
        sales: this.sales,
        rentalProducts: this.rentalProducts,
        rentalLosses: this.rentalLosses,
        rentals: this.rentals,
        loans: this.loans,
        watchlist: this.watchlist,
        projects: this.projects
      });
    } catch (e) {
      console.warn('[Supabase] Erro ao sincronizar com banco:', e);
    }
  }

  async exportDataToFile() {
    const data = {
      app: 'EstoquePro',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      products: this.products,
      sales: this.sales,
      rentalProducts: this.rentalProducts,
      rentalLosses: this.rentalLosses,
      rentals: this.rentals,
      loans: this.loans,
      watchlist: this.watchlist,
      projects: this.projects
    };

    const jsonStr = JSON.stringify(data, null, 2);

    // Try modern File System Access API if available
    if ('showSaveFilePicker' in window) {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: `estoquepro_dados_${new Date().toISOString().split('T')[0]}.json`,
          types: [{
            description: 'Arquivo JSON de Dados do EstoquePro',
            accept: { 'application/json': ['.json'] }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(jsonStr);
        await writable.close();
        this.showToast('Dados salvos no arquivo do PC com sucesso!', 'success');
        return;
      } catch (err) {
        if (err.name === 'AbortError') return; // User cancelled
      }
    }

    // Standard download fallback
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().split('T')[0];
    const a = document.createElement('a');
    a.href = url;
    a.download = `estoquepro_dados_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    this.showToast('Arquivo de dados salvo na pasta do PC com sucesso!', 'success');
  }

  importDataFromFile(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target.result);
        if (parsed && (Array.isArray(parsed.products) || Array.isArray(parsed.rentalProducts) || Array.isArray(parsed.loans) || Array.isArray(parsed.watchlist) || Array.isArray(parsed.projects))) {
          this.products = Array.isArray(parsed.products) ? parsed.products : [];
          this.sales = Array.isArray(parsed.sales) ? parsed.sales : [];
          this.rentalProducts = Array.isArray(parsed.rentalProducts) ? parsed.rentalProducts : [];
          this.rentals = Array.isArray(parsed.rentals) ? parsed.rentals : [];
          this.loadRentalLosses(parsed.rentalLosses);
          this.loans = Array.isArray(parsed.loans) ? parsed.loans : [];
          this.watchlist = Array.isArray(parsed.watchlist) ? parsed.watchlist : [];
          this.projects = Array.isArray(parsed.projects) ? parsed.projects : [];
          this.saveData();
          this.renderCurrentSection();
          this.showToast('Dados carregados com sucesso a partir do arquivo do PC!', 'success');
        } else {
          this.showToast('Arquivo inválido ou em formato incompatível.', 'error');
        }
      } catch (err) {
        this.showToast('Erro ao ler o arquivo JSON.', 'error');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  seedData() {
    this.products = [];
    this.sales = [];
    this.rentalProducts = [];
    this.rentalLosses = [];
    this.rentals = [];
    this.loans = [];
    this.watchlist = [];
    this.projects = [];
    this.saveData();
  }

  createSaleRecord(product, qty, discount, date, taxRate = 0) {
    let subtotal = product.sellPrice * qty;
    let discountAmount = subtotal * (discount / 100);
    let total = subtotal - discountAmount;
    let feeAmount = total * (taxRate / 100);
    let cost = product.costPrice * qty;
    let profit = total - cost - feeAmount;

    return {
      id: this.generateId(),
      productId: product.id,
      productName: product.name,
      productCategory: product.category,
      quantity: qty,
      unitPrice: product.sellPrice,
      costPrice: product.costPrice,
      discount: discount,
      fee: taxRate,
      feeAmount: feeAmount,
      total: total,
      profit: profit,
      date: date,
      accessData: product.accessData || '',
      status: 'completed'
    };
  }

  // ============ DASHBOARD ============

  renderDashboard() {
    this.updateDashboardStats();
    this.renderLowStockAlerts();
    this.renderRecentActivity();
    this.renderDashboardCharts();
  }

  updateDashboardStats() {
    // Total products
    const totalProducts = this.products.length;
    const elTotalProducts = document.getElementById('stat-total-products');
    if (elTotalProducts) this.animateValue(elTotalProducts, totalProducts);

    // Total stock value
    let stockValue = 0;
    this.products.forEach(p => stockValue += p.quantity * p.costPrice);
    const elStockValue = document.getElementById('stat-inventory-value');
    if (elStockValue) this.animateCurrency(elStockValue, stockValue);

    // Monthly sales & profit (excluding refunded)
    const now = new Date();
    let monthlySales = 0;
    let monthlyProfit = 0;

    this.sales.forEach(s => {
      if (s.status === 'refunded') return;
      const d = new Date(s.date);
      if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
        monthlySales += s.total;
        monthlyProfit += s.profit;
      }
    });

    const elMonthlySales = document.getElementById('stat-monthly-sales');
    if (elMonthlySales) this.animateCurrency(elMonthlySales, monthlySales);

    const elMonthlyProfit = document.getElementById('stat-monthly-profit');
    if (elMonthlyProfit) this.animateCurrency(elMonthlyProfit, monthlyProfit);

    // Lucro Presumido (Estoque em Mão)
    let projectedProfit = 0;
    this.products.forEach(p => {
      if (p.quantity > 0) {
        const taxRate = p.taxRate || 0;
        const feePerUnit = p.sellPrice * (taxRate / 100);
        const netUnitProfit = p.sellPrice - p.costPrice - feePerUnit;
        projectedProfit += p.quantity * netUnitProfit;
      }
    });

    const elProjectedProfit = document.getElementById('stat-projected-profit');
    if (elProjectedProfit) this.animateCurrency(elProjectedProfit, projectedProfit);

    const monthlyInvestment = this.products.reduce((total, product) => total + (product.investmentEvents || [])
      .filter(event => {
        const date = new Date(event.date);
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      })
      .reduce((sum, event) => sum + (parseFloat(event.quantity) || 0) * (parseFloat(event.unitCost) || 0), 0), 0)
      + this.rentalProducts.filter(product => {
        const date = new Date(product.createdAt);
        return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear();
      }).reduce((sum, product) => sum + (parseFloat(product.investment) || 0), 0);
    const elMonthlyInvestment = document.getElementById('stat-monthly-investment');
    if (elMonthlyInvestment) this.animateCurrency(elMonthlyInvestment, monthlyInvestment);

    // Update profit icon color
    const profitIcon = document.getElementById('profit-icon-wrapper');
    if (profitIcon) {
      profitIcon.className = 'stat-icon-wrapper ' + (monthlyProfit >= 0 ? 'green' : 'red');
    }
  }

  renderLowStockAlerts() {
    const container = document.getElementById('low-stock-alerts');
    if (!container) return;

    const lowStock = this.products.filter(p => p.quantity <= p.minStock);

    if (lowStock.length === 0) {
      container.innerHTML = '<div class="empty-state">✅ Todos os produtos estão com estoque regular.</div>';
      return;
    }

    container.innerHTML = lowStock.map(p => {
      const isDanger = p.quantity === 0;
      return `
        <div class="alert-item">
          <div class="alert-item-left">
            <div class="alert-dot ${isDanger ? 'danger' : 'warning'}"></div>
            <div>
              <div class="alert-name">${p.name}</div>
              <div class="alert-detail">${p.code} • ${p.category}</div>
            </div>
          </div>
          <div>
            <div class="alert-qty ${isDanger ? 'danger' : 'warning'}">${p.quantity} un.</div>
            <div class="alert-detail">Mín: ${p.minStock}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  renderRecentActivity() {
    const container = document.getElementById('recent-activity');
    if (!container) return;

    const recentSales = this.sales
      .filter(s => s.status !== 'refunded')
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 6);

    if (recentSales.length === 0) {
      container.innerHTML = '<div class="empty-state">Nenhuma atividade recente.</div>';
      return;
    }

    container.innerHTML = recentSales.map(s => `
      <div class="activity-item">
        <div class="activity-icon sale">
          <i data-lucide="shopping-cart" style="width:16px;height:16px;"></i>
        </div>
        <div style="flex:1;">
          <div class="activity-text">${s.quantity}x ${s.productName}</div>
          <div class="activity-time">${this.formatDate(s.date)} — ${this.formatCurrency(s.total)}</div>
        </div>
      </div>
    `).join('');

    this.refreshIcons();
  }

  renderDashboardCharts() {
    if (typeof Chart === 'undefined') return;

    // Chart.js dark theme defaults
    Chart.defaults.color = '#94a3b8';
    Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(15, 23, 42, 0.95)';
    Chart.defaults.plugins.tooltip.titleColor = '#f8fafc';
    Chart.defaults.plugins.tooltip.bodyColor = '#e2e8f0';
    Chart.defaults.plugins.tooltip.borderColor = 'rgba(148, 163, 184, 0.2)';
    Chart.defaults.plugins.tooltip.borderWidth = 1;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.padding = 12;

    this.renderSalesChart();
    this.renderTopProductsChart();
  }

  renderSalesChart() {
    const canvas = document.getElementById('salesChart');
    if (!canvas) return;

    if (this.charts.sales) this.charts.sales.destroy();

    const labels = [];
    const data = [];

    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      labels.push(d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }));

      let total = 0;
      this.sales.forEach(s => {
        if (s.status === 'refunded') return;
        const sd = new Date(s.date);
        if (sd.toDateString() === d.toDateString()) {
          total += s.total;
        }
      });
      data.push(total);
    }

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 280);
    gradient.addColorStop(0, 'rgba(139, 92, 246, 0.3)');
    gradient.addColorStop(1, 'rgba(139, 92, 246, 0.0)');

    this.charts.sales = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Vendas (R$)',
          data,
          borderColor: '#8b5cf6',
          backgroundColor: gradient,
          borderWidth: 2.5,
          pointBackgroundColor: '#a78bfa',
          pointBorderColor: '#1e1b4b',
          pointBorderWidth: 2,
          pointRadius: 5,
          pointHoverRadius: 7,
          fill: true,
          tension: 0.4
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => 'R$ ' + ctx.parsed.y.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { callback: v => 'R$ ' + v.toLocaleString('pt-BR') }
          },
          x: {
            grid: { display: false }
          }
        }
      }
    });
  }

  renderTopProductsChart() {
    const canvas = document.getElementById('topProductsChart');
    if (!canvas) return;

    if (this.charts.topProducts) this.charts.topProducts.destroy();

    const productSales = {};
    this.sales.forEach(s => {
      if (s.status === 'refunded') return;
      if (!productSales[s.productId]) {
        productSales[s.productId] = { name: s.productName, qty: 0 };
      }
      productSales[s.productId].qty += s.quantity;
    });

    const sorted = Object.values(productSales).sort((a, b) => b.qty - a.qty).slice(0, 5);
    
    if (sorted.length === 0) return;

    this.charts.topProducts = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels: sorted.map(i => i.name),
        datasets: [{
          data: sorted.map(i => i.qty),
          backgroundColor: ['#8b5cf6', '#10b981', '#f59e0b', '#3b82f6', '#f43f5e'],
          borderWidth: 0,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            position: 'right',
            labels: {
              color: '#94a3b8',
              usePointStyle: true,
              padding: 16,
              font: { size: 12 }
            }
          }
        }
      }
    });
  }

  // ============ PRODUCTS ============

  renderProductsTable(searchTerm = '') {
    const tbody = document.getElementById('products-table-body');
    if (!tbody) return;

    const filterCat = document.getElementById('category-filter')?.value || 'all';
    const sortVal = document.getElementById('sort-products')?.value || 'name-asc';

    // Filter
    let filtered = this.products.filter(p => {
      const matchSearch = !searchTerm ||
        p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.code.toLowerCase().includes(searchTerm.toLowerCase());
      const matchCat = filterCat === 'all' || p.category === filterCat;
      return matchSearch && matchCat;
    });

    // Sort
    filtered.sort((a, b) => {
      switch (sortVal) {
        case 'name-asc': return a.name.localeCompare(b.name, 'pt-BR');
        case 'name-desc': return b.name.localeCompare(a.name, 'pt-BR');
        case 'stock-asc': return a.quantity - b.quantity;
        case 'stock-desc': return b.quantity - a.quantity;
        case 'price-asc': return a.sellPrice - b.sellPrice;
        case 'price-desc': return b.sellPrice - a.sellPrice;
        default: return 0;
      }
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-state">Nenhum produto encontrado.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(p => {
      const taxRate = p.taxRate || 0;
      const feePerUnit = p.sellPrice * (taxRate / 100);
      const netUnitProfit = p.sellPrice - p.costPrice - feePerUnit;
      const margin = p.sellPrice > 0 ? ((netUnitProfit / p.sellPrice) * 100).toFixed(1) : '0.0';

      let statusClass, statusText;
      if (p.quantity === 0) {
        statusClass = 'badge-danger';
        statusText = 'Sem Estoque';
      } else if (p.quantity <= p.minStock) {
        statusClass = 'badge-warning';
        statusText = 'Estoque Baixo';
      } else {
        statusClass = 'badge-success';
        statusText = 'Em Estoque';
      }

      return `
        <tr>
          <td><strong style="color:var(--text-dim);font-size:0.8rem;">${p.code}</strong></td>
          <td>
            <div style="font-weight:600;color:var(--text-main);">${p.name}</div>
            ${p.description ? `<div style="font-size:0.75rem;color:var(--text-dim);margin-top:2px;">${p.description}</div>` : ''}
          </td>
          <td>${p.category}</td>
          <td style="text-align:center;font-weight:600;color:${p.quantity === 0 ? 'var(--accent-rose)' : p.quantity <= p.minStock ? 'var(--accent-amber)' : 'var(--text-secondary)'};">${p.quantity}</td>
          <td>${this.formatCurrency(p.costPrice)}</td>
          <td style="font-weight:600;">${this.formatCurrency(p.sellPrice)}</td>
          <td style="color:${taxRate > 0 ? 'var(--accent-amber)' : 'var(--text-dim)'};">${taxRate > 0 ? taxRate + '%' : '0%'}</td>
          <td style="font-weight:600;color:${parseFloat(margin) >= 30 ? 'var(--accent-emerald)' : parseFloat(margin) >= 15 ? 'var(--accent-amber)' : 'var(--accent-rose)'};">${this.formatCurrency(netUnitProfit)} (${margin}%)</td>
          <td><span class="badge ${statusClass}">${statusText}</span></td>
          <td>
            <div class="actions-cell">
              <button class="btn-icon view btn-view-access-data" data-id="${p.id}" title="${p.accessData ? 'Ver Dados/Chaves' : 'Sem Dados Cadastrados'}" style="color:${p.accessData ? 'var(--accent-blue)' : 'var(--text-dim)'};">
                <i data-lucide="key" style="width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon edit btn-edit" data-id="${p.id}" title="Editar">
                <i data-lucide="edit-2" style="width:16px;height:16px;"></i>
              </button>
              <button type="button" class="btn-icon btn-mark-product-lost" data-id="${p.id}" title="${p.quantity > 0 ? 'Marcar como perdido' : 'Sem unidades disponíveis para marcar como perdida'}" aria-label="Marcar como perdido" ${p.quantity <= 0 ? 'disabled' : ''}>
                <i data-lucide="triangle-alert" aria-hidden="true" style="color:var(--accent-amber);width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon delete btn-delete" data-id="${p.id}" title="Excluir">
                <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  markProductLost(id) {
    const product = this.products.find(item => item.id === id);
    if (!product || product.quantity <= 0) return;
    if (!confirm(`Marcar uma unidade de "${product.name}" como perdida? O estoque será reduzido em 1.`)) return;

    product.quantity -= 1;
    product.updatedAt = new Date().toISOString();
    product.lossEvents = [...(product.lossEvents || []), { date: product.updatedAt, quantity: 1, unitCost: parseFloat(product.costPrice) || 0 }];
    this.saveData();
    this.renderProductsTable();
    this.showToast(`Uma unidade de "${product.name}" foi marcada como perdida.`, 'warning');
  }

  openProductModal(id = null) {
    const modal = document.getElementById('product-modal');
    const title = document.getElementById('product-modal-title');
    const form = document.getElementById('product-form');
    const idField = document.getElementById('product-id');

    form.reset();
    idField.value = '';

    if (id) {
      const p = this.products.find(x => x.id === id);
      if (p) {
        title.textContent = 'Editar Produto';
        idField.value = p.id;
        document.getElementById('product-name').value = p.name;
        document.getElementById('product-category').value = p.category;
        document.getElementById('product-stock').value = p.quantity;
        document.getElementById('product-min-stock').value = p.minStock;
        document.getElementById('product-cost-price').value = p.costPrice;
        document.getElementById('product-sell-price').value = p.sellPrice;
        document.getElementById('product-tax-rate').value = p.taxRate || 0;
        document.getElementById('product-description').value = p.description || '';
        document.getElementById('product-access-data').value = p.accessData || '';
      }
    } else {
      title.textContent = 'Novo Produto';
      document.getElementById('product-tax-rate').value = 0;
      document.getElementById('product-access-data').value = '';
    }

    modal.classList.remove('hidden');
    this.refreshIcons();
  }

  handleProductSubmit(e) {
    e.preventDefault();

    const id = document.getElementById('product-id').value;
    const name = document.getElementById('product-name').value.trim();
    const category = document.getElementById('product-category').value;
    const quantity = parseInt(document.getElementById('product-stock').value) || 0;
    const minStock = parseInt(document.getElementById('product-min-stock').value) || 0;
    const costPrice = parseFloat(document.getElementById('product-cost-price').value) || 0;
    const sellPrice = parseFloat(document.getElementById('product-sell-price').value) || 0;
    const taxRate = parseFloat(document.getElementById('product-tax-rate').value) || 0;
    const description = document.getElementById('product-description').value.trim();
    const accessData = document.getElementById('product-access-data').value.trim();

    // Validation
    if (!name) return this.showToast('Nome do produto é obrigatório.', 'error');
    if (costPrice < 0) return this.showToast('Preço de custo não pode ser negativo.', 'error');
    if (sellPrice <= 0) return this.showToast('Preço de venda deve ser maior que zero.', 'error');
    if (taxRate < 0 || taxRate > 100) return this.showToast('Taxa deve ser entre 0 e 100%.', 'error');
    if (sellPrice <= costPrice) this.showToast('Atenção: preço de venda igual ou menor que o custo.', 'warning');

    const now = new Date().toISOString();

    if (id) {
      // Update
      const index = this.products.findIndex(p => p.id === id);
      if (index !== -1) {
        const previous = this.products[index];
        const addedQuantity = Math.max(0, quantity - (parseInt(previous.quantity) || 0));
        this.products[index] = {
          ...this.products[index],
          name, category, quantity, minStock, costPrice, sellPrice, taxRate, description, accessData,
          investmentEvents: [...(previous.investmentEvents || []), ...(addedQuantity > 0 && costPrice > 0 ? [{ date: now, quantity: addedQuantity, unitCost: costPrice }] : [])],
          updatedAt: now
        };
        this.showToast('Produto atualizado com sucesso!', 'success');
      }
    } else {
      // Create
      this.products.push({
        id: this.generateId(),
        code: this.generateCode(),
        name, category, quantity, minStock, costPrice, sellPrice, taxRate, description, accessData,
        createdAt: now,
        investmentEvents: quantity > 0 && costPrice > 0 ? [{ date: now, quantity, unitCost: costPrice }] : [],
        updatedAt: now
      });
      this.showToast('Produto adicionado com sucesso!', 'success');
    }

    this.saveData();
    this.closeModal('product-modal');
    this.renderProductsTable();
  }

  openDeleteModal(id) {
    const product = this.products.find(p => p.id === id);
    if (!product) return;

    this.deleteTargetId = id;
    const nameEl = document.getElementById('delete-item-name');
    if (nameEl) nameEl.textContent = product.name;

    const modal = document.getElementById('delete-modal');
    modal.classList.remove('hidden');
    this.refreshIcons();
  }

  executeDelete() {
    if (!this.deleteTargetId) return;

    this.products = this.products.filter(p => p.id !== this.deleteTargetId);
    this.deleteTargetId = null;

    this.saveData();
    this.closeModal('delete-modal');
    this.renderProductsTable();
    this.showToast('Produto excluído com sucesso.', 'success');
  }

  openClearModal() {
    const modal = document.getElementById('clear-modal');
    if (modal) {
      modal.classList.remove('hidden');
      this.refreshIcons();
    }
  }

  executeClearAll() {
    this.products = [];
    this.sales = [];
    this.rentalProducts = [];
    this.rentalLosses = [];
    this.rentals = [];
    this.loans = [];
    this.watchlist = [];
    this.projects = [];
    this.saveData();
    this.closeModal('clear-modal');
    this.renderCurrentSection();
    this.showToast('Todos os dados foram limpos.', 'success');
  }

  // ============ WATCHLIST ============

  getWatchlistPurposeLabel(purpose) {
    return purpose === 'pre_sale' ? 'Cuidado pré-venda' : 'Possível compra';
  }

  getWatchlistPriorityMeta(priority) {
    if (priority === 'high') return { label: 'Alta', className: 'badge-danger' };
    if (priority === 'low') return { label: 'Baixa', className: 'badge-secondary' };
    return { label: 'Média', className: 'badge-warning' };
  }

  getWatchlistStatusMeta(status) {
    switch (status) {
      case 'waiting': return { label: 'Aguardando', className: 'badge-warning' };
      case 'ready': return { label: 'Pronto', className: 'badge-success' };
      case 'archived': return { label: 'Arquivado', className: 'badge-secondary' };
      default: return { label: 'Observando', className: 'badge-info' };
    }
  }

  isSafeHttpUrl(value) {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  renderWatchlistTable(searchTerm = '') {
    const tbody = document.getElementById('watchlist-table-body');
    if (!tbody) return;

    const purposeFilter = document.getElementById('watchlist-purpose-filter')?.value || 'all';
    const statusFilter = document.getElementById('watchlist-status-filter')?.value || 'all';
    const sortValue = document.getElementById('watchlist-sort')?.value || 'relevance';
    const term = (searchTerm || document.getElementById('global-search')?.value || '').trim().toLowerCase();

    let filtered = (this.watchlist || []).filter(item => {
      const matchPurpose = purposeFilter === 'all' || item.purpose === purposeFilter;
      const matchStatus = statusFilter === 'all' || item.status === statusFilter;
      const matchSearch = !term ||
        (item.name || '').toLowerCase().includes(term) ||
        (item.productUrl || '').toLowerCase().includes(term) ||
        (item.description || '').toLowerCase().includes(term) ||
        (item.notes || '').toLowerCase().includes(term) ||
        (item.accessData || '').toLowerCase().includes(term);
      return matchPurpose && matchStatus && matchSearch;
    });

    const priorityOrder = { high: 0, medium: 1, low: 2 };
    filtered.sort((a, b) => {
      if (sortValue === 'value-asc') return (a.referencePrice || 0) - (b.referencePrice || 0);
      if (sortValue === 'value-desc') return (b.referencePrice || 0) - (a.referencePrice || 0);
      if (sortValue === 'purpose') return this.getWatchlistPurposeLabel(a.purpose).localeCompare(this.getWatchlistPurposeLabel(b.purpose), 'pt-BR');
      const pa = priorityOrder[a.priority] ?? 1;
      const pb = priorityOrder[b.priority] ?? 1;
      if (pa !== pb) return pa - pb;
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-state">Nenhum item na lista de observação.</td></tr>';
      this.refreshIcons();
      return;
    }

    tbody.innerHTML = filtered.map(item => {
      const purposeLabel = this.getWatchlistPurposeLabel(item.purpose);
      const priority = this.getWatchlistPriorityMeta(item.priority);
      const status = this.getWatchlistStatusMeta(item.status);
      const hasSafeUrl = this.isSafeHttpUrl(item.productUrl);
      const displayUrl = hasSafeUrl ? item.productUrl.replace(/^https?:\/\//i, '') : '';
      const linkHtml = hasSafeUrl
        ? `<a class="watchlist-link" href="${item.productUrl}" target="_blank" rel="noopener noreferrer" title="${item.productUrl}">${displayUrl}</a>`
        : '<span class="text-muted">—</span>';
      const priceHtml = item.referencePrice > 0 ? this.formatCurrency(item.referencePrice) : '—';
      const salePriceHtml = item.possibleSalePrice > 0 ? this.formatCurrency(item.possibleSalePrice) : '—';
      const possibleProfit = (item.possibleSalePrice || 0) - (item.referencePrice || 0);
      const possibleProfitPercent = item.referencePrice > 0 ? (possibleProfit / item.referencePrice) * 100 : null;
      const profitHtml = item.possibleSalePrice > 0
        ? `${this.formatCurrency(possibleProfit)}${possibleProfitPercent === null ? '' : ` (${possibleProfitPercent.toFixed(1)}%)`}`
        : '—';
      const dateHtml = item.createdAt ? this.formatDate(item.createdAt).split(',')[0] : '—';

      return `
        <tr>
          <td>
            <div style="font-weight:600;color:var(--text-main);">${item.name}</div>
            ${item.description ? `<div style="font-size:0.75rem;color:var(--text-dim);margin-top:2px;">${item.description}</div>` : ''}
          </td>
          <td>${linkHtml}</td>
          <td>${purposeLabel}</td>
          <td><span class="badge ${priority.className}">${priority.label}</span></td>
          <td style="font-weight:600;">${priceHtml}</td>
          <td style="font-weight:600;">${salePriceHtml}</td>
          <td style="font-weight:600;color:${possibleProfit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)'};">${profitHtml}</td>
          <td><span class="badge ${status.className}">${status.label}</span></td>
          <td style="color:var(--text-dim);font-size:0.85rem;">${dateHtml}</td>
          <td>
            <div class="actions-cell">
              <button class="btn-icon view btn-move-watchlist-to-stock" data-id="${item.id}" title="Enviar para o estoque">
                <i data-lucide="package-plus" style="width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon edit btn-edit-watchlist" data-id="${item.id}" title="Editar">
                <i data-lucide="edit-2" style="width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon delete btn-delete-watchlist" data-id="${item.id}" title="Excluir">
                <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  openWatchlistModal(id = null) {
    const modal = document.getElementById('watchlist-modal');
    const title = document.getElementById('watchlist-modal-title');
    const form = document.getElementById('watchlist-form');
    const idField = document.getElementById('watchlist-id');
    if (!modal || !form || !idField) return;

    form.reset();
    idField.value = '';
    document.getElementById('watchlist-purpose').value = 'buy';
    document.getElementById('watchlist-priority').value = 'medium';
    document.getElementById('watchlist-status').value = 'watching';

    if (id) {
      const item = this.watchlist.find(x => x.id === id);
      if (item) {
        title.textContent = 'Editar Item da Lista';
        idField.value = item.id;
        document.getElementById('watchlist-name').value = item.name || '';
        document.getElementById('watchlist-url').value = item.productUrl || '';
        document.getElementById('watchlist-purpose').value = item.purpose || 'buy';
        document.getElementById('watchlist-priority').value = item.priority || 'medium';
        document.getElementById('watchlist-price').value = item.referencePrice || '';
        document.getElementById('watchlist-sale-price').value = item.possibleSalePrice || '';
        document.getElementById('watchlist-status').value = item.status || 'watching';
        document.getElementById('watchlist-description').value = item.description || '';
        document.getElementById('watchlist-notes').value = item.notes || '';
        document.getElementById('watchlist-access-data').value = item.accessData || '';
      }
    } else {
      title.textContent = 'Novo Item na Lista';
    }

    modal.classList.remove('hidden');
    this.refreshIcons();
  }

  handleWatchlistSubmit(e) {
    e.preventDefault();

    const id = document.getElementById('watchlist-id').value;
    const name = document.getElementById('watchlist-name').value.trim();
    const productUrl = document.getElementById('watchlist-url').value.trim();
    const purpose = document.getElementById('watchlist-purpose').value;
    const priority = document.getElementById('watchlist-priority').value;
    const referencePrice = parseFloat(document.getElementById('watchlist-price').value) || 0;
    const possibleSalePrice = parseFloat(document.getElementById('watchlist-sale-price').value) || 0;
    const status = document.getElementById('watchlist-status').value;
    const description = document.getElementById('watchlist-description').value.trim();
    const notes = document.getElementById('watchlist-notes').value.trim();
    const accessData = document.getElementById('watchlist-access-data').value.trim();

    if (!name) return this.showToast('Nome do produto é obrigatório.', 'error');
    if (purpose !== 'pre_sale' && !productUrl) return this.showToast('O link de referência é obrigatório para possíveis compras.', 'error');
    if (productUrl && !this.isSafeHttpUrl(productUrl)) {
      return this.showToast('Informe um link válido começando com http:// ou https://.', 'error');
    }
    if (referencePrice < 0) return this.showToast('O preço de referência não pode ser negativo.', 'error');
    if (possibleSalePrice < 0) return this.showToast('O possível preço de venda não pode ser negativo.', 'error');
    if (purpose === 'pre_sale' && !accessData) return this.showToast('Informe os dados de acesso para contas em pré-venda.', 'error');

    const now = new Date().toISOString();

    if (id) {
      const index = this.watchlist.findIndex(item => item.id === id);
      if (index !== -1) {
        this.watchlist[index] = {
          ...this.watchlist[index],
          name, productUrl, purpose, priority, referencePrice, possibleSalePrice, status, description, notes, accessData,
          updatedAt: now
        };
        this.showToast('Item da lista atualizado!', 'success');
      }
    } else {
      this.watchlist.push({
        id: this.generateId(),
        name, productUrl, purpose, priority, referencePrice, possibleSalePrice, status, description, notes, accessData,
        createdAt: now,
        updatedAt: now
      });
      this.showToast('Item adicionado à lista de observação!', 'success');
    }

    this.saveData();
    this.closeModal('watchlist-modal');
    this.renderWatchlistTable();
  }

  deleteWatchlistItem(id) {
    const item = this.watchlist.find(x => x.id === id);
    if (!item) return;
    if (!confirm(`Excluir "${item.name}" da lista de observação?`)) return;

    this.watchlist = this.watchlist.filter(x => x.id !== id);
    this.saveData();
    this.renderWatchlistTable();
    this.showToast('Item removido da lista de observação.', 'success');
  }

  moveWatchlistItemToStock(id) {
    const item = this.watchlist.find(x => x.id === id);
    if (!item) return;
    if (!item.possibleSalePrice || item.possibleSalePrice <= 0) {
      return this.showToast('Informe um possível preço de venda antes de enviar o item ao estoque.', 'error');
    }
    if (!confirm(`Enviar "${item.name}" para o estoque?`)) return;

    const now = new Date().toISOString();
    this.products.push({
      id: this.generateId(),
      code: this.generateCode(),
      name: item.name,
      category: item.purpose === 'pre_sale' ? 'Contas & Acessos' : 'Outros Digitais',
      quantity: 1,
      minStock: 0,
      costPrice: item.referencePrice || 0,
      sellPrice: item.possibleSalePrice,
      taxRate: 0,
      description: item.description || item.notes || '',
      accessData: item.accessData || '',
      createdAt: now,
      updatedAt: now
    });
    this.watchlist = this.watchlist.filter(x => x.id !== id);
    this.saveData();
    this.renderWatchlistTable();
    this.showToast('Item enviado para o estoque com sucesso!', 'success');
  }

  // ============ PROJECTS ============

  getProjectStatusMeta(status) {
    switch (status) {
      case 'planning': return { label: 'Planejamento', className: 'badge-secondary' };
      case 'paused': return { label: 'Pausado', className: 'badge-warning' };
      case 'completed': return { label: 'Concluído', className: 'badge-success' };
      default: return { label: 'Em andamento', className: 'badge-info' };
    }
  }

  getProjectPriorityMeta(priority) {
    if (priority === 'high') return { label: 'Alta', className: 'badge-danger' };
    if (priority === 'low') return { label: 'Baixa', className: 'badge-secondary' };
    return { label: 'Média', className: 'badge-warning' };
  }

  getProjectStats(project) {
    const tasks = Array.isArray(project?.tasks) ? project.tasks : [];
    const total = tasks.length;
    const done = tasks.filter(t => t.done).length;
    const pending = total - done;
    const progress = total === 0 ? (project?.status === 'completed' ? 100 : 0) : Math.round((done / total) * 100);
    return { total, done, pending, progress };
  }

  formatShortDate(dateStr) {
    if (!dateStr) return '';
    const parts = String(dateStr).split('-');
    if (parts.length !== 3) return dateStr;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  isProjectOverdue(project) {
    if (!project?.dueDate || project.status === 'completed') return false;
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    return project.dueDate < todayStr;
  }

  getFilteredProjects(searchTerm = '') {
    const statusFilter = document.getElementById('projects-status-filter')?.value || 'all';
    const priorityFilter = document.getElementById('projects-priority-filter')?.value || 'all';
    const sortVal = document.getElementById('projects-sort')?.value || 'recent';
    const term = (searchTerm || document.getElementById('global-search')?.value || '').trim().toLowerCase();

    const filtered = (this.projects || []).filter(p => {
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchPriority = priorityFilter === 'all' || p.priority === priorityFilter;
      const tasksText = (Array.isArray(p.tasks) ? p.tasks : []).map(t => t.title || '').join(' ');
      const matchSearch = !term ||
        (p.name || '').toLowerCase().includes(term) ||
        (p.description || '').toLowerCase().includes(term) ||
        (p.remainingNotes || '').toLowerCase().includes(term) ||
        tasksText.toLowerCase().includes(term);
      return matchStatus && matchPriority && matchSearch;
    });

    filtered.sort((a, b) => {
      if (sortVal === 'name-asc') return (a.name || '').localeCompare(b.name || '', 'pt-BR');
      if (sortVal === 'progress-desc') return this.getProjectStats(b).progress - this.getProjectStats(a).progress;
      if (sortVal === 'due-date') {
        const da = a.dueDate || '9999-12-31';
        const db = b.dueDate || '9999-12-31';
        return da.localeCompare(db);
      }
      return (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');
    });

    return filtered;
  }

  renderProjectsSection(searchTerm = '') {
    this.renderProjectsSummary();
    const filtered = this.getFilteredProjects(searchTerm);

    if (filtered.length > 0 && !filtered.some(p => p.id === this.selectedProjectId)) {
      this.selectedProjectId = filtered[0].id;
    } else if (filtered.length === 0) {
      this.selectedProjectId = null;
    }

    this.renderProjectsList(filtered);
    const selected = this.projects.find(p => p.id === this.selectedProjectId) || null;
    this.renderProjectDetail(selected);
    this.refreshIcons();
  }

  renderProjectsSummary() {
    const projects = Array.isArray(this.projects) ? this.projects : [];
    let totalTasks = 0;
    let doneTasks = 0;
    let activeProjects = 0;

    projects.forEach(p => {
      if (p.status === 'in_progress') activeProjects++;
      const s = this.getProjectStats(p);
      totalTasks += s.total;
      doneTasks += s.done;
    });

    const elTotal = document.getElementById('stat-projects-total');
    const elActive = document.getElementById('stat-projects-active');
    const elDone = document.getElementById('stat-projects-tasks-done');
    const elPending = document.getElementById('stat-projects-tasks-pending');

    if (elTotal) elTotal.textContent = projects.length;
    if (elActive) elActive.textContent = activeProjects;
    if (elDone) elDone.textContent = `${doneTasks} / ${totalTasks}`;
    if (elPending) elPending.textContent = totalTasks - doneTasks;
  }

  renderProjectsList(filtered) {
    const listEl = document.getElementById('projects-list');
    const countEl = document.getElementById('projects-list-count');
    if (countEl) countEl.textContent = filtered.length;
    if (!listEl) return;

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="project-empty-inline">Nenhum projeto encontrado.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(project => {
      const status = this.getProjectStatusMeta(project.status);
      const priority = this.getProjectPriorityMeta(project.priority);
      const stats = this.getProjectStats(project);
      const isSelected = project.id === this.selectedProjectId;
      const overdue = this.isProjectOverdue(project);
      const fillClass = project.status === 'completed' || (stats.total > 0 && stats.pending === 0)
        ? 'completed'
        : (project.status === 'paused' ? 'paused' : '');
      const dueHtml = project.dueDate
        ? `<span class="project-due-chip ${overdue ? 'overdue' : ''}"><i data-lucide="calendar"></i>${this.formatShortDate(project.dueDate)}</span>`
        : '';

      return `
        <button type="button" class="project-card ${isSelected ? 'active' : ''}" data-id="${project.id}">
          <div class="project-card-top">
            <span class="project-card-title">${this.escapeHtml(project.name)}</span>
          </div>
          ${project.description ? `<p class="project-card-desc">${this.escapeHtml(project.description)}</p>` : ''}
          <div class="project-badges-row">
            <span class="badge ${status.className}">${status.label}</span>
            <span class="badge ${priority.className}">${priority.label}</span>
            ${dueHtml}
          </div>
          <div class="project-progress">
            <div class="project-progress-bar">
              <div class="project-progress-fill ${fillClass}" style="width: ${stats.progress}%;"></div>
            </div>
            <div class="project-progress-meta">
              <span><strong>${stats.done}/${stats.total}</strong> tarefas (${stats.progress}%)</span>
              <span>${stats.pending > 0 ? `Faltam ${stats.pending}` : (stats.total > 0 ? 'Tudo feito' : 'Sem tarefas')}</span>
            </div>
          </div>
        </button>
      `;
    }).join('');
  }

  renderProjectDetail(project) {
    const panel = document.getElementById('project-detail-panel');
    if (!panel) return;

    if (!project) {
      panel.innerHTML = `
        <div class="card project-empty-detail">
          <i data-lucide="folder-open"></i>
          <h3>Nenhum projeto selecionado</h3>
          <p class="text-sm text-muted">Crie um novo projeto para organizar sua lista de tarefas e acompanhar o que ainda falta fazer.</p>
          <button type="button" class="btn btn-primary btn-empty-new-project">
            <i data-lucide="plus"></i>
            Criar Primeiro Projeto
          </button>
        </div>
      `;
      this.refreshIcons();
      return;
    }

    const tasks = Array.isArray(project.tasks) ? project.tasks : [];
    const stats = this.getProjectStats(project);
    const priority = this.getProjectPriorityMeta(project.priority);
    const overdue = this.isProjectOverdue(project);
    const fillClass = project.status === 'completed' || (stats.total > 0 && stats.pending === 0)
      ? 'completed'
      : (project.status === 'paused' ? 'paused' : '');

    const filteredTasks = tasks.filter(t => {
      if (this.projectTaskFilter === 'pending') return !t.done;
      if (this.projectTaskFilter === 'done') return t.done;
      return true;
    });

    const pendingTasks = tasks.filter(t => !t.done);

    const tasksHtml = filteredTasks.length === 0
      ? `<div class="project-empty-inline">${tasks.length === 0 ? 'Nenhuma tarefa adicionada ainda.' : 'Nenhuma tarefa neste filtro.'}</div>`
      : filteredTasks.map(task => `
        <div class="project-task-item ${task.done ? 'done' : ''}">
          <button type="button" class="project-task-checkbox ${task.done ? 'checked' : ''} btn-toggle-project-task"
            data-project-id="${project.id}" data-task-id="${task.id}"
            title="${task.done ? 'Marcar como pendente' : 'Marcar como concluída'}">
            ${task.done ? '<i data-lucide="check"></i>' : ''}
          </button>
          <div class="project-task-content">
            <div class="project-task-title">${this.escapeHtml(task.title)}</div>
            ${task.done && task.completedAt ? `<div class="project-task-meta">Concluída em ${this.formatDate(task.completedAt)}</div>` : ''}
            ${this.renderTaskImagesHtml(project.id, task)}
          </div>
          <div class="project-task-actions">
            <button type="button" class="btn-icon attach btn-attach-task-image"
              data-project-id="${project.id}" data-task-id="${task.id}" title="Anexar imagem">
              <i data-lucide="image-plus" style="width:15px;height:15px;"></i>
            </button>
            <button type="button" class="btn-icon edit btn-edit-project-task"
              data-project-id="${project.id}" data-task-id="${task.id}" title="Editar tarefa">
              <i data-lucide="edit-3" style="width:15px;height:15px;"></i>
            </button>
            <button type="button" class="btn-icon delete btn-delete-project-task"
              data-project-id="${project.id}" data-task-id="${task.id}" title="Excluir tarefa">
              <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
            </button>
          </div>
        </div>
      `).join('');

    const pendingHtml = pendingTasks.length === 0
      ? `<div class="project-empty-inline all-done">${tasks.length === 0 ? 'Adicione tarefas ou pendências abaixo para acompanhar o que falta fazer.' : '🎉 Tudo concluído neste projeto!'}</div>`
      : pendingTasks.map(task => `
        <div class="project-task-item project-pending-item">
          <button type="button" class="project-task-checkbox btn-toggle-project-task"
            data-project-id="${project.id}" data-task-id="${task.id}" title="Concluir esta pendência">
          </button>
          <div class="project-task-content">
            <div class="project-task-title">${this.escapeHtml(task.title)}</div>
            ${this.renderTaskImagesHtml(project.id, task)}
          </div>
          <div class="project-task-actions">
            <button type="button" class="btn-icon attach btn-attach-task-image"
              data-project-id="${project.id}" data-task-id="${task.id}" title="Anexar imagem">
              <i data-lucide="image-plus" style="width:15px;height:15px;"></i>
            </button>
            <button type="button" class="btn-icon delete btn-delete-project-task"
              data-project-id="${project.id}" data-task-id="${task.id}" title="Remover pendência">
              <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
            </button>
          </div>
        </div>
      `).join('');

    panel.innerHTML = `
      <div class="card">
        <div class="project-detail-header">
          <div class="project-detail-title-wrap">
            <h2 class="project-detail-title">${this.escapeHtml(project.name)}</h2>
            ${project.description ? `<p class="project-detail-desc">${this.escapeHtml(project.description)}</p>` : ''}
            <div class="project-badges-row" style="margin-bottom:0;">
              <span class="badge ${priority.className}">Prioridade ${priority.label}</span>
              ${project.dueDate ? `<span class="project-due-chip ${overdue ? 'overdue' : ''}"><i data-lucide="calendar"></i>Prazo: ${this.formatShortDate(project.dueDate)}${overdue ? ' (atrasado)' : ''}</span>` : ''}
              <span class="project-due-chip"><i data-lucide="clock"></i>Atualizado: ${this.formatDate(project.updatedAt || project.createdAt)}</span>
            </div>
          </div>
          <div class="project-detail-actions">
            <select id="project-detail-status" class="form-select project-status-select" data-id="${project.id}">
              <option value="planning" ${project.status === 'planning' ? 'selected' : ''}>Planejamento</option>
              <option value="in_progress" ${project.status === 'in_progress' ? 'selected' : ''}>Em andamento</option>
              <option value="paused" ${project.status === 'paused' ? 'selected' : ''}>Pausado</option>
              <option value="completed" ${project.status === 'completed' ? 'selected' : ''}>Concluído</option>
            </select>
            <button type="button" class="btn btn-secondary btn-sm btn-edit-project" data-id="${project.id}">
              <i data-lucide="edit-3"></i>
              Editar
            </button>
            <button type="button" class="btn btn-danger btn-sm btn-delete-project" data-id="${project.id}">
              <i data-lucide="trash-2"></i>
              Excluir
            </button>
          </div>
        </div>

        <div class="project-progress">
          <div class="project-progress-bar large">
            <div class="project-progress-fill ${fillClass}" style="width: ${stats.progress}%;"></div>
          </div>
          <div class="project-progress-meta">
            <span>Progresso geral: <strong>${stats.progress}%</strong> (${stats.done} de ${stats.total} tarefas concluídas)</span>
            <span>${stats.pending > 0 ? `<strong class="text-warning">${stats.pending} pendente${stats.pending > 1 ? 's' : ''}</strong>` : (stats.total > 0 ? '<strong class="text-emerald">Projeto concluído</strong>' : 'Adicione tarefas abaixo')}</span>
          </div>
        </div>
      </div>

      <div class="project-work-grid">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title project-tasks-header-title">
              <i data-lucide="list-todo" style="width:18px;height:18px;color:var(--accent-purple);"></i>
              Lista de Tarefas
            </h3>
            <span class="badge badge-secondary">${stats.done}/${stats.total}</span>
          </div>

          <div class="project-inline-form-wrap">
            <form id="project-task-form" class="project-inline-form">
              <input type="text" id="project-task-input" class="form-input" placeholder="Nova tarefa... (ou cole uma imagem)" required>
              <button type="button" class="btn btn-secondary btn-sm project-image-attach-btn btn-attach-draft-image" data-form-key="task" title="Anexar imagem à nova tarefa">
                <i data-lucide="image-plus"></i>
              </button>
              <button type="submit" class="btn btn-primary btn-sm">
                <i data-lucide="plus"></i>
                Adicionar
              </button>
            </form>
            <div id="project-task-draft-images" class="project-draft-images ${this.pendingTaskDraftImages.task.length ? '' : 'hidden'}"></div>
          </div>

          <div class="project-task-tabs">
            <button type="button" class="project-task-tab ${this.projectTaskFilter === 'all' ? 'active' : ''}" data-filter="all">Todas (${stats.total})</button>
            <button type="button" class="project-task-tab ${this.projectTaskFilter === 'pending' ? 'active' : ''}" data-filter="pending">Pendentes (${stats.pending})</button>
            <button type="button" class="project-task-tab ${this.projectTaskFilter === 'done' ? 'active' : ''}" data-filter="done">Concluídas (${stats.done})</button>
          </div>

          <div id="project-tasks-list" class="project-tasks-list">
            ${tasksHtml}
          </div>
        </div>

        <div class="card project-pending-card">
          <div class="card-header">
            <h3 class="card-title">
              <i data-lucide="alert-circle" style="width:18px;height:18px;color:var(--accent-amber);"></i>
              O que ainda falta fazer
            </h3>
            <span class="badge ${pendingTasks.length > 0 ? 'badge-warning' : 'badge-success'}">
              ${pendingTasks.length > 0 ? `${pendingTasks.length} pendente${pendingTasks.length > 1 ? 's' : ''}` : 'Em dia'}
            </span>
          </div>

          <div class="project-inline-form-wrap">
            <form id="project-pending-form" class="project-inline-form">
              <input type="text" id="project-pending-input" class="form-input" placeholder="Adicionar algo que ainda falta fazer..." required>
              <button type="button" class="btn btn-secondary btn-sm project-image-attach-btn btn-attach-draft-image" data-form-key="pending" title="Anexar imagem à pendência">
                <i data-lucide="image-plus"></i>
              </button>
              <button type="submit" class="btn btn-secondary btn-sm">
                <i data-lucide="plus"></i>
                Incluir
              </button>
            </form>
            <div id="project-pending-draft-images" class="project-draft-images ${this.pendingTaskDraftImages.pending.length ? '' : 'hidden'}"></div>
          </div>

          <div id="project-pending-list" class="project-pending-list">
            ${pendingHtml}
          </div>

          <div class="project-pending-notes-block">
            <div class="project-pending-notes-header">
              <label for="project-remaining-notes">Anotações do que ainda falta fazer</label>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-save-project-notes" data-project-id="${project.id}">
                <i data-lucide="save"></i>
                Salvar notas
              </button>
            </div>
            <textarea id="project-remaining-notes" class="form-input" data-project-id="${project.id}" rows="4" placeholder="Anote detalhes, pendências externas, bloqueios ou próximos passos...&#10;Ex: Aguardando resposta do fornecedor, falta ajustar preço final..."></textarea>
          </div>
        </div>
      </div>
    `;

    const notesEl = document.getElementById('project-remaining-notes');
    if (notesEl) notesEl.value = project.remainingNotes || '';
    this.renderTaskDraftImages('task');
    this.renderTaskDraftImages('pending');
    this.refreshIcons();
  }

  openProjectModal(id = null) {
    const modal = document.getElementById('project-modal');
    const title = document.getElementById('project-modal-title');
    const idInput = document.getElementById('project-id');
    const nameInput = document.getElementById('project-name');
    const descInput = document.getElementById('project-description');
    const statusInput = document.getElementById('project-status');
    const priorityInput = document.getElementById('project-priority');
    const dueDateInput = document.getElementById('project-due-date');
    const initialTasksGroup = document.getElementById('project-initial-tasks-group');
    const initialTasksInput = document.getElementById('project-initial-tasks');
    const remainingNotesInput = document.getElementById('project-remaining-notes-input');

    if (!modal) return;

    if (id) {
      const project = this.projects.find(p => p.id === id);
      if (!project) return;
      if (title) title.textContent = 'Editar Projeto';
      idInput.value = project.id;
      nameInput.value = project.name || '';
      descInput.value = project.description || '';
      statusInput.value = project.status || 'in_progress';
      priorityInput.value = project.priority || 'medium';
      dueDateInput.value = project.dueDate || '';
      remainingNotesInput.value = project.remainingNotes || '';
      initialTasksGroup?.classList.add('hidden');
      if (initialTasksInput) initialTasksInput.value = '';
    } else {
      if (title) title.textContent = 'Novo Projeto';
      idInput.value = '';
      nameInput.value = '';
      descInput.value = '';
      statusInput.value = 'in_progress';
      priorityInput.value = 'medium';
      dueDateInput.value = '';
      remainingNotesInput.value = '';
      initialTasksGroup?.classList.remove('hidden');
      if (initialTasksInput) initialTasksInput.value = '';
    }

    modal.classList.remove('hidden');
    this.refreshIcons();
    setTimeout(() => nameInput?.focus(), 50);
  }

  handleProjectSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('project-id')?.value.trim();
    const name = document.getElementById('project-name')?.value.trim();
    const description = document.getElementById('project-description')?.value.trim() || '';
    const status = document.getElementById('project-status')?.value || 'in_progress';
    const priority = document.getElementById('project-priority')?.value || 'medium';
    const dueDate = document.getElementById('project-due-date')?.value || '';
    const remainingNotes = document.getElementById('project-remaining-notes-input')?.value.trim() || '';
    const initialTasksRaw = document.getElementById('project-initial-tasks')?.value || '';

    if (!name) {
      this.showToast('Informe o nome do projeto.', 'error');
      return;
    }

    const now = new Date().toISOString();

    if (id) {
      const project = this.projects.find(p => p.id === id);
      if (!project) return;
      project.name = name;
      project.description = description;
      project.status = status;
      project.priority = priority;
      project.dueDate = dueDate;
      project.remainingNotes = remainingNotes;
      project.updatedAt = now;
      this.selectedProjectId = project.id;
      this.showToast('Projeto atualizado com sucesso!', 'success');
    } else {
      const initialTasks = initialTasksRaw
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
        .map(taskTitle => ({
          id: this.generateId(),
          title: taskTitle,
          done: false,
          createdAt: now,
          completedAt: null
        }));

      const newProject = {
        id: this.generateId(),
        name,
        description,
        status,
        priority,
        dueDate,
        tasks: initialTasks,
        remainingNotes,
        createdAt: now,
        updatedAt: now
      };
      this.projects.unshift(newProject);
      this.selectedProjectId = newProject.id;
      this.projectTaskFilter = 'all';
      this.showToast('Projeto criado com sucesso!', 'success');
    }

    this.saveData();
    this.closeModal('project-modal');
    this.renderProjectsSection();
  }

  deleteProject(id) {
    const project = this.projects.find(p => p.id === id);
    if (!project) return;
    if (!confirm(`Deseja realmente excluir o projeto "${project.name}" e todas as suas tarefas?`)) return;

    this.projects = this.projects.filter(p => p.id !== id);
    if (this.selectedProjectId === id) {
      this.selectedProjectId = this.projects[0]?.id || null;
    }
    this.saveData();
    this.renderProjectsSection();
    this.showToast('Projeto excluído com sucesso!', 'success');
  }

  updateProjectStatus(id, status) {
    const project = this.projects.find(p => p.id === id);
    if (!project) return;
    project.status = status;
    project.updatedAt = new Date().toISOString();
    this.saveData();
    this.renderProjectsSection();
    this.showToast('Status do projeto atualizado!', 'success');
  }

  handleAddProjectTask(e, inputId, successMsg, formKey = 'task') {
    e.preventDefault();
    const project = this.projects.find(p => p.id === this.selectedProjectId);
    if (!project) return;

    const input = document.getElementById(inputId);
    const taskTitle = input?.value.trim();
    if (!taskTitle) return;

    const draftImages = Array.isArray(this.pendingTaskDraftImages[formKey])
      ? [...this.pendingTaskDraftImages[formKey]]
      : [];

    if (!Array.isArray(project.tasks)) project.tasks = [];
    const now = new Date().toISOString();
    const newTask = {
      id: this.generateId(),
      title: taskTitle,
      done: false,
      images: draftImages,
      createdAt: now,
      completedAt: null
    };
    project.tasks.push(newTask);
    const prevUpdatedAt = project.updatedAt;
    project.updatedAt = now;

    if (!this.saveData()) {
      project.tasks.pop();
      project.updatedAt = prevUpdatedAt;
      return;
    }

    this.pendingTaskDraftImages[formKey] = [];
    this.renderProjectsSection();
    this.showToast(successMsg, 'success');
    setTimeout(() => document.getElementById(inputId)?.focus(), 30);
  }

  toggleProjectTask(projectId, taskId) {
    const project = this.projects.find(p => p.id === projectId);
    if (!project || !Array.isArray(project.tasks)) return;
    const task = project.tasks.find(t => t.id === taskId);
    if (!task) return;

    const now = new Date().toISOString();
    task.done = !task.done;
    task.completedAt = task.done ? now : null;
    project.updatedAt = now;

    this.saveData();
    this.renderProjectsSection();
  }

  editProjectTask(projectId, taskId) {
    const project = this.projects.find(p => p.id === projectId);
    if (!project || !Array.isArray(project.tasks)) return;
    const task = project.tasks.find(t => t.id === taskId);
    if (!task) return;

    const updatedTitle = prompt('Editar tarefa:', task.title);
    if (updatedTitle === null) return;
    const trimmed = updatedTitle.trim();
    if (!trimmed) {
      this.showToast('O título da tarefa não pode ficar vazio.', 'warning');
      return;
    }

    task.title = trimmed;
    project.updatedAt = new Date().toISOString();
    this.saveData();
    this.renderProjectsSection();
    this.showToast('Tarefa atualizada!', 'success');
  }

  deleteProjectTask(projectId, taskId) {
    const project = this.projects.find(p => p.id === projectId);
    if (!project || !Array.isArray(project.tasks)) return;

    project.tasks = project.tasks.filter(t => t.id !== taskId);
    project.updatedAt = new Date().toISOString();
    this.saveData();
    this.renderProjectsSection();
    this.showToast('Tarefa removida.', 'warning');
  }

  saveProjectRemainingNotes(projectId, showFeedback = true) {
    const project = this.projects.find(p => p.id === projectId);
    const notesEl = document.getElementById('project-remaining-notes');
    if (!project || !notesEl) return;

    const nextValue = notesEl.value;
    if (!showFeedback && (project.remainingNotes || '') === nextValue) return;

    project.remainingNotes = nextValue;
    project.updatedAt = new Date().toISOString();
    this.saveData();
    if (showFeedback) {
      this.showToast('Notas do que ainda falta fazer salvas!', 'success');
    }
  }

  isSafeImageDataUrl(value) {
    return typeof value === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value);
  }

  getTaskImages(task) {
    if (!Array.isArray(task?.images)) return [];
    return task.images.filter(img => img && this.isSafeImageDataUrl(img.dataUrl));
  }

  renderTaskImagesHtml(projectId, task) {
    const images = this.getTaskImages(task);
    if (images.length === 0) return '';

    const thumbs = images.map((img, idx) => `
      <div class="project-task-thumb">
        <button type="button" class="project-task-thumb-btn btn-open-task-image"
          data-project-id="${projectId}" data-task-id="${task.id}" data-image-index="${idx}"
          title="Ver imagem: ${this.escapeHtml(img.name || 'imagem')}">
          <img src="${img.dataUrl}" alt="${this.escapeHtml(img.name || 'Imagem da tarefa')}" loading="lazy">
        </button>
        <button type="button" class="project-task-thumb-remove btn-remove-task-image"
          data-project-id="${projectId}" data-task-id="${task.id}" data-image-id="${img.id}"
          title="Remover imagem">
          <i data-lucide="x"></i>
        </button>
      </div>
    `).join('');

    return `<div class="project-task-images">${thumbs}</div>`;
  }

  renderTaskDraftImages(formKey) {
    const containerId = formKey === 'pending' ? 'project-pending-draft-images' : 'project-task-draft-images';
    const container = document.getElementById(containerId);
    if (!container) return;

    const images = this.pendingTaskDraftImages[formKey] || [];
    if (images.length === 0) {
      container.innerHTML = '';
      container.classList.add('hidden');
      return;
    }

    container.classList.remove('hidden');
    container.innerHTML = images.map(img => `
      <div class="project-task-thumb" title="${this.escapeHtml(img.name || 'Imagem anexada')}">
        <img src="${img.dataUrl}" alt="${this.escapeHtml(img.name || 'Prévia da imagem')}">
        <button type="button" class="project-task-thumb-remove btn-remove-draft-image"
          data-form-key="${formKey}" data-image-id="${img.id}" title="Remover imagem">
          <i data-lucide="x"></i>
        </button>
      </div>
    `).join('');
    this.refreshIcons();
  }

  openTaskImagePicker(target) {
    this.taskImageTarget = target;
    const input = document.getElementById('project-task-image-input');
    if (!input) return;
    input.value = '';
    input.click();
  }

  handleTaskImageInputChange(e) {
    const files = Array.from(e.target.files || []);
    const target = this.taskImageTarget;
    e.target.value = '';
    this.taskImageTarget = null;
    if (!files.length || !target) return;
    this.processTaskImageFiles(files, target);
  }

  async processTaskImageFiles(files, target) {
    const MAX_IMAGES_PER_TASK = 10;
    const imageFiles = files.filter(f => f && f.type && f.type.startsWith('image/'));
    if (imageFiles.length === 0) {
      this.showToast('Selecione apenas arquivos de imagem.', 'warning');
      return;
    }

    let currentCount = 0;
    if (target.mode === 'task') {
      const project = this.projects.find(p => p.id === target.projectId);
      const task = project?.tasks?.find(t => t.id === target.taskId);
      if (!task) return;
      currentCount = this.getTaskImages(task).length;
    } else {
      currentCount = (this.pendingTaskDraftImages[target.formKey] || []).length;
    }

    const availableSlots = MAX_IMAGES_PER_TASK - currentCount;
    if (availableSlots <= 0) {
      this.showToast(`Limite de ${MAX_IMAGES_PER_TASK} imagens por tarefa atingido.`, 'warning');
      return;
    }

    const selectedFiles = imageFiles.slice(0, availableSlots);
    if (imageFiles.length > availableSlots) {
      this.showToast(`Apenas ${availableSlots} imagem(ns) foram adicionadas (limite de ${MAX_IMAGES_PER_TASK} por tarefa).`, 'warning');
    }

    const processed = [];
    for (const file of selectedFiles) {
      try {
        const compressed = await this.readAndCompressImage(file);
        processed.push(compressed);
      } catch (err) {
        this.showToast(err.message || `Não foi possível processar "${file.name}".`, 'error');
      }
    }

    if (processed.length === 0) return;

    if (target.mode === 'draft') {
      const key = target.formKey === 'pending' ? 'pending' : 'task';
      this.pendingTaskDraftImages[key] = [...(this.pendingTaskDraftImages[key] || []), ...processed];
      this.renderTaskDraftImages(key);
      this.showToast(
        processed.length === 1 ? 'Imagem pronta para anexar à tarefa!' : `${processed.length} imagens prontas para anexar!`,
        'success'
      );
      return;
    }

    const project = this.projects.find(p => p.id === target.projectId);
    const task = project?.tasks?.find(t => t.id === target.taskId);
    if (!project || !task) return;

    if (!Array.isArray(task.images)) task.images = [];
    const prevImages = [...task.images];
    const prevUpdatedAt = project.updatedAt;
    task.images.push(...processed);
    project.updatedAt = new Date().toISOString();

    if (!this.saveData()) {
      task.images = prevImages;
      project.updatedAt = prevUpdatedAt;
      return;
    }

    this.renderProjectsSection();
    this.showToast(
      processed.length === 1 ? 'Imagem adicionada à tarefa!' : `${processed.length} imagens adicionadas à tarefa!`,
      'success'
    );
  }

  readAndCompressImage(file) {
    const MAX_RAW_BYTES = 10 * 1024 * 1024;
    if (file.size > MAX_RAW_BYTES) {
      return Promise.reject(new Error(`A imagem "${file.name}" excede 10 MB.`));
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`Erro ao ler "${file.name}".`));
      reader.onload = () => {
        const originalDataUrl = reader.result;
        if (file.type === 'image/gif' && file.size <= 600 * 1024) {
          return resolve({
            id: this.generateId(),
            name: file.name || 'imagem.gif',
            dataUrl: originalDataUrl,
            addedAt: new Date().toISOString()
          });
        }

        const img = new Image();
        img.onerror = () => reject(new Error(`Formato de imagem inválido: "${file.name}".`));
        img.onload = () => {
          const MAX_SIDE = 1280;
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;
          if (width > MAX_SIDE || height > MAX_SIDE) {
            const ratio = Math.min(MAX_SIDE / width, MAX_SIDE / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          let outDataUrl = canvas.toDataURL('image/webp', 0.78);
          let ext = 'webp';
          if (!outDataUrl.startsWith('data:image/webp')) {
            outDataUrl = canvas.toDataURL('image/jpeg', 0.8);
            ext = 'jpg';
          }

          const baseName = (file.name || 'imagem').replace(/\.[^.]+$/, '');
          resolve({
            id: this.generateId(),
            name: `${baseName}.${ext}`,
            dataUrl: outDataUrl,
            addedAt: new Date().toISOString()
          });
        };
        img.src = originalDataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  removeDraftTaskImage(formKey, imageId) {
    const key = formKey === 'pending' ? 'pending' : 'task';
    this.pendingTaskDraftImages[key] = (this.pendingTaskDraftImages[key] || []).filter(img => img.id !== imageId);
    this.renderTaskDraftImages(key);
  }

  deleteTaskImage(projectId, taskId, imageId) {
    const project = this.projects.find(p => p.id === projectId);
    const task = project?.tasks?.find(t => t.id === taskId);
    if (!project || !task || !Array.isArray(task.images)) return;

    task.images = task.images.filter(img => img.id !== imageId);
    project.updatedAt = new Date().toISOString();
    this.saveData();
    this.renderProjectsSection();
    this.showToast('Imagem removida da tarefa.', 'warning');
  }

  openProjectImageModal(projectId, taskId, imageIndex = 0) {
    const project = this.projects.find(p => p.id === projectId);
    const task = project?.tasks?.find(t => t.id === taskId);
    const images = this.getTaskImages(task);
    if (!project || !task || images.length === 0) return;

    const safeIndex = Math.max(0, Math.min(imageIndex, images.length - 1));
    this.imagePreviewState = { projectId, taskId, imageIndex: safeIndex };
    this.updateProjectImageModal();
    document.getElementById('project-image-modal')?.classList.remove('hidden');
    this.refreshIcons();
  }

  updateProjectImageModal() {
    if (!this.imagePreviewState) return;
    const { projectId, taskId, imageIndex } = this.imagePreviewState;
    const project = this.projects.find(p => p.id === projectId);
    const task = project?.tasks?.find(t => t.id === taskId);
    const images = this.getTaskImages(task);

    if (!task || images.length === 0) {
      this.closeModal('project-image-modal');
      this.imagePreviewState = null;
      return;
    }

    const safeIndex = Math.max(0, Math.min(imageIndex, images.length - 1));
    this.imagePreviewState.imageIndex = safeIndex;
    const img = images[safeIndex];

    const titleEl = document.getElementById('project-image-modal-title');
    const counterEl = document.getElementById('project-image-modal-counter');
    const previewEl = document.getElementById('project-image-preview');
    const metaEl = document.getElementById('project-image-modal-meta');
    const downloadEl = document.getElementById('btn-download-project-image');
    const prevBtn = document.getElementById('btn-prev-project-image');
    const nextBtn = document.getElementById('btn-next-project-image');

    if (titleEl) titleEl.textContent = task.title;
    if (counterEl) counterEl.textContent = `Imagem ${safeIndex + 1} de ${images.length}`;
    if (previewEl) {
      previewEl.src = img.dataUrl;
      previewEl.alt = img.name || task.title;
    }
    if (metaEl) {
      const dateStr = img.addedAt ? ` • Adicionada em ${this.formatDate(img.addedAt)}` : '';
      metaEl.textContent = `${img.name || 'imagem'}${dateStr}`;
    }
    if (downloadEl) {
      downloadEl.href = img.dataUrl;
      downloadEl.download = img.name || 'imagem.webp';
    }
    if (prevBtn) prevBtn.disabled = images.length <= 1;
    if (nextBtn) nextBtn.disabled = images.length <= 1;
  }

  navigateProjectImageModal(delta) {
    if (!this.imagePreviewState) return;
    const { projectId, taskId, imageIndex } = this.imagePreviewState;
    const project = this.projects.find(p => p.id === projectId);
    const task = project?.tasks?.find(t => t.id === taskId);
    const images = this.getTaskImages(task);
    if (images.length <= 1) return;

    this.imagePreviewState.imageIndex = (imageIndex + delta + images.length) % images.length;
    this.updateProjectImageModal();
  }

  deleteCurrentPreviewImage() {
    if (!this.imagePreviewState) return;
    const { projectId, taskId, imageIndex } = this.imagePreviewState;
    const project = this.projects.find(p => p.id === projectId);
    const task = project?.tasks?.find(t => t.id === taskId);
    const images = this.getTaskImages(task);
    const img = images[imageIndex];
    if (!img) return;

    this.deleteTaskImage(projectId, taskId, img.id);
    this.updateProjectImageModal();
  }

  // ============ ACCESS DATA & REFUNDS ============

  openAccessDataModal(productId) {
    const product = this.products.find(p => p.id === productId);
    if (!product) return;

    const nameEl = document.getElementById('access-modal-product-name');
    const contentEl = document.getElementById('access-modal-content');
    if (nameEl) nameEl.textContent = product.name;
    if (contentEl) contentEl.value = product.accessData || 'Nenhuma informação ou chave cadastrada para este produto.';

    const modal = document.getElementById('access-data-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  openSaleAccessModal(saleId) {
    const sale = this.sales.find(s => s.id === saleId);
    if (!sale) return;

    const nameEl = document.getElementById('access-modal-product-name');
    const contentEl = document.getElementById('access-modal-content');
    if (nameEl) nameEl.textContent = `${sale.productName} (Venda de ${this.formatDate(sale.date)})`;
    if (contentEl) contentEl.value = sale.accessData || 'Nenhuma informação ou chave registrada para esta venda.';

    const modal = document.getElementById('access-data-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  copyAccessDataToClipboard() {
    const contentEl = document.getElementById('access-modal-content');
    if (!contentEl || !contentEl.value) return;

    navigator.clipboard.writeText(contentEl.value)
      .then(() => this.showToast('Dados copiados para a área de transferência!', 'success'))
      .catch(() => this.showToast('Erro ao copiar dados.', 'error'));
  }

  openRefundModal(saleId) {
    const sale = this.sales.find(s => s.id === saleId);
    if (!sale || sale.status === 'refunded') return;

    this.refundTargetId = saleId;

    const nameEl = document.getElementById('refund-item-name');
    if (nameEl) nameEl.textContent = `${sale.quantity}x ${sale.productName} (${this.formatCurrency(sale.total)})`;

    const returnStockInput = document.getElementById('refund-return-stock');
    if (returnStockInput) returnStockInput.checked = true;

    const modal = document.getElementById('refund-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  executeRefund() {
    if (!this.refundTargetId) return;

    const sale = this.sales.find(s => s.id === this.refundTargetId);
    if (!sale || sale.status === 'refunded') return;

    const returnStock = document.getElementById('refund-return-stock').checked;
    const now = new Date().toISOString();
    if (returnStock) {
      const quantity = Number(sale.quantity);
      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        return this.showToast('Quantidade da venda inválida para devolução.', 'error');
      }
      let product = this.products.find(p => String(p.id) === String(sale.productId));
      if (!product) {
        product = {
          id: sale.productId || this.generateId(),
          code: this.generateCode(),
          name: sale.productName,
          category: sale.productCategory || 'Outros Digitais',
          quantity: 0, minStock: 0,
          costPrice: sale.costPrice, sellPrice: sale.unitPrice, taxRate: sale.fee || 0,
          accessData: sale.accessData || '', description: '',
          createdAt: now, investmentEvents: []
        };
        this.products.push(product);
        sale.productId = product.id;
      }
      product.quantity = Number(product.quantity) + quantity;
      product.updatedAt = now;
    }
    sale.status = 'refunded';
    sale.refundedAt = now;
    sale.stockReturned = returnStock;

    this.refundTargetId = null;
    this.saveData();
    this.closeModal('refund-modal');
    this.renderCurrentSection();
    this.showToast(returnStock ? 'Venda reembolsada e quantidade devolvida ao estoque.' : 'Venda reembolsada sem devolução ao estoque.', 'success');
  }

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.add('hidden');
  }

  // ============ SALES ============

  renderSalesSection() {
    this.populateSaleProductSelect();
    this.renderSalesHistory();
    this.updateSalePreview();
  }

  populateSaleProductSelect() {
    const select = document.getElementById('sale-product');
    if (!select) return;

    const currentVal = select.value;
    select.innerHTML = '<option value="" disabled selected>Selecione um produto</option>';

    const available = this.products
      .filter(p => p.quantity > 0)
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    available.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = `${p.code} - ${p.name} (Est: ${p.quantity} | ${this.formatCurrency(p.sellPrice)})`;
      if (p.id === currentVal) opt.selected = true;
      select.appendChild(opt);
    });
  }

  updateSalePreview() {
    const productId = document.getElementById('sale-product')?.value;
    const qty = parseInt(document.getElementById('sale-quantity')?.value) || 0;
    const discount = parseFloat(document.getElementById('sale-discount')?.value) || 0;
    const taxRate = parseFloat(document.getElementById('sale-tax-rate')?.value) || 0;

    const product = this.products.find(p => p.id === productId);

    let subtotal = 0;
    let discountAmount = 0;
    let total = 0;
    let feeAmount = 0;

    if (product && qty > 0) {
      subtotal = product.sellPrice * qty;
      discountAmount = subtotal * (discount / 100);
      total = subtotal - discountAmount;
      feeAmount = total * (taxRate / 100);
    }

    const elSubtotal = document.getElementById('sale-subtotal');
    const elDiscount = document.getElementById('sale-discount-val');
    const elFee = document.getElementById('sale-fee-val');
    const elTotal = document.getElementById('sale-total');

    if (elSubtotal) elSubtotal.textContent = this.formatCurrency(subtotal);
    if (elDiscount) elDiscount.textContent = '- ' + this.formatCurrency(discountAmount);
    if (elFee) elFee.textContent = '- ' + this.formatCurrency(feeAmount);
    if (elTotal) elTotal.textContent = this.formatCurrency(total);
  }

  handleSaleSubmit(e) {
    e.preventDefault();

    const productId = document.getElementById('sale-product').value;
    const qty = parseInt(document.getElementById('sale-quantity').value) || 0;
    const discount = parseFloat(document.getElementById('sale-discount').value) || 0;
    const taxRate = parseFloat(document.getElementById('sale-tax-rate').value) || 0;

    if (!productId) return this.showToast('Selecione um produto.', 'error');
    if (qty <= 0) return this.showToast('Quantidade deve ser maior que zero.', 'error');
    if (discount < 0 || discount > 100) return this.showToast('Desconto deve ser entre 0 e 100%.', 'error');
    if (taxRate < 0 || taxRate > 100) return this.showToast('Taxa deve ser entre 0 e 100%.', 'error');

    const productIndex = this.products.findIndex(p => p.id === productId);
    if (productIndex === -1) return this.showToast('Produto não encontrado.', 'error');

    const product = this.products[productIndex];

    if (qty > product.quantity) {
      return this.showToast(`Estoque insuficiente. Disponível: ${product.quantity} un.`, 'error');
    }

    // Create sale
    const sale = this.createSaleRecord(product, qty, discount, new Date().toISOString(), taxRate);
    this.sales.unshift(sale);

    // Decrease stock
    this.products[productIndex].quantity -= qty;
    this.products[productIndex].updatedAt = new Date().toISOString();

    this.saveData();
    this.showToast(`Venda registrada! Lucro: ${this.formatCurrency(sale.profit)}`, 'success');

    // Reset form
    document.getElementById('new-sale-form').reset();
    this.updateSalePreview();
    this.populateSaleProductSelect();
    this.renderSalesHistory();
  }

  deleteSale(id) {
    const sale = this.sales.find(s => s.id === id);
    if (!sale) return;
    const impact = sale.status === 'refunded'
      ? 'A venda já foi reembolsada.'
      : 'Os valores desta venda serão removidos dos relatórios.';
    if (!confirm(`Excluir a venda de ${sale.quantity} × ${sale.productName} do histórico? ${impact} O estoque será mantido. Esta ação é definitiva.`)) return;

    this.sales = this.sales.filter(s => s.id !== id);
    this.saveData();
    this.renderSalesHistory(document.getElementById('global-search')?.value.trim() || '');
    this.showToast('Venda excluída do histórico.', 'success');
  }

  renderSalesHistory(searchTerm = '') {
    const tbody = document.getElementById('sales-table-body');
    if (!tbody) return;

    let filtered = [...this.sales];

    if (searchTerm) {
      filtered = filtered.filter(s =>
        s.productName.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-state">Nenhuma venda registrada.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(s => {
      const isRefunded = s.status === 'refunded';
      const hasAccessData = !!s.accessData;

      return `
        <tr style="${isRefunded ? 'opacity:0.6;background:rgba(244,63,94,0.03);' : ''}">
          <td style="white-space:nowrap;">
            ${this.formatDate(s.date)}
            ${isRefunded ? '<br><span class="badge badge-danger" style="font-size:0.65rem;margin-top:3px;display:inline-block;">Reembolsado</span>' : ''}
          </td>
          <td style="font-weight:600;color:var(--text-main);">${s.productName}</td>
          <td style="text-align:center;">${s.quantity}</td>
          <td>${this.formatCurrency(s.unitPrice)}</td>
          <td style="text-align:center;color:${s.discount > 0 ? 'var(--accent-amber)' : 'var(--text-dim)'};">${s.discount > 0 ? s.discount + '%' : '—'}</td>
          <td style="text-align:center;color:${(s.fee || 0) > 0 ? 'var(--accent-amber)' : 'var(--text-dim)'};">${(s.fee || 0) > 0 ? s.fee + '% (' + this.formatCurrency(s.feeAmount || 0) + ')' : '—'}</td>
          <td style="font-weight:600;${isRefunded ? 'text-decoration:line-through;color:var(--text-dim);' : ''}">${this.formatCurrency(s.total)}</td>
          <td style="font-weight:600;color:${isRefunded ? 'var(--text-dim)' : s.profit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)'};${isRefunded ? 'text-decoration:line-through;' : ''}">${this.formatCurrency(s.profit)}</td>
          <td>
            <div class="actions-cell">
              ${hasAccessData ? `
                <button class="btn-icon edit btn-view-sale-access" data-id="${s.id}" title="Ver Chaves / Dados de Acesso" style="color:var(--accent-blue);">
                  <i data-lucide="key" style="width:16px;height:16px;"></i>
                </button>
              ` : ''}
              ${!isRefunded ? `
                <button class="btn-icon delete btn-refund" data-id="${s.id}" title="Reembolsar Venda" style="color:var(--accent-rose);">
                  <i data-lucide="rotate-ccw" style="width:16px;height:16px;"></i>
                </button>
              ` : ''}
              <button type="button" class="btn-icon delete btn-delete-sale" data-id="${s.id}" title="Excluir venda do histórico" aria-label="Excluir venda do histórico">
                <i data-lucide="trash-2" aria-hidden="true" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    this.refreshIcons();
  }

  // ============ REPORTS ============

  renderReports() {
    const startInput = document.getElementById('report-date-start');
    const endInput = document.getElementById('report-date-end');

    // Default to last 30 days
    if (startInput && !startInput.value) {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      startInput.value = d.toISOString().split('T')[0];
    }
    if (endInput && !endInput.value) {
      endInput.value = new Date().toISOString().split('T')[0];
    }

    let startDate = startInput ? new Date(startInput.value + 'T00:00:00') : new Date(0);
    let endDate = endInput ? new Date(endInput.value + 'T23:59:59.999') : new Date();

    // Filter sales
    const filtered = this.sales.filter(s => {
      if (s.status === 'refunded') return false;
      const d = new Date(s.date);
      return d >= startDate && d <= endDate;
    });

    // Calculate totals
    let totalRevenue = 0;
    let totalCost = 0;
    let totalFees = 0;

    filtered.forEach(s => {
      totalRevenue += s.total;
      totalCost += s.costPrice * s.quantity;
      totalFees += s.feeAmount || (s.total * ((s.fee || 0) / 100));
    });

    const inPeriod = date => {
      if (!date) return false;
      const value = new Date(date);
      return value >= startDate && value <= endDate;
    };
    const rentalRevenue = this.rentals.filter(r => inPeriod(r.startDate) && r.status !== 'lost')
      .reduce((sum, r) => sum + (parseFloat(r.totalCharged) || 0), 0);
    const stockInvestment = this.products.reduce((sum, p) => sum + (p.investmentEvents || [])
      .filter(event => inPeriod(event.date))
      .reduce((subtotal, event) => subtotal + (parseFloat(event.quantity) || 0) * (parseFloat(event.unitCost) || 0), 0), 0);
    const stockLosses = this.products.reduce((sum, p) => sum + (p.lossEvents || [])
      .filter(event => inPeriod(event.date))
      .reduce((subtotal, event) => subtotal + (parseFloat(event.quantity) || 0) * (parseFloat(event.unitCost) || 0), 0), 0);
    const rentalLossValue = this.rentalLosses.filter(loss => inPeriod(loss.date))
      .reduce((sum, loss) => sum + loss.quantity * loss.unitCost, 0);
    const rentalInvestment = this.rentalProducts.filter(p => inPeriod(p.createdAt))
      .reduce((sum, p) => sum + (parseFloat(p.investment) || 0), 0);
    const unpaid = this.loans.filter(l => l.status === 'uncollectible' && inPeriod(l.uncollectibleAt))
      .reduce((sum, l) => sum + Math.max(0, (parseFloat(l.totalToReceive) || 0) - (parseFloat(l.amountPaid) || 0)), 0);

    const salesProfit = totalRevenue - totalCost - totalFees;
    const netProfit = salesProfit + rentalRevenue - unpaid - stockLosses - rentalLossValue;

    // Update summary cards
    const elRevenue = document.getElementById('report-total-revenue');
    const elCost = document.getElementById('report-total-cost');
    const elFees = document.getElementById('report-total-fees');
    const elProfit = document.getElementById('report-net-profit');

    if (elRevenue) elRevenue.textContent = this.formatCurrency(totalRevenue);
    if (elCost) elCost.textContent = this.formatCurrency(totalCost);
    if (elFees) elFees.textContent = this.formatCurrency(totalFees);
    if (elProfit) {
      elProfit.textContent = this.formatCurrency(netProfit);
      elProfit.style.color = netProfit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)';
    }
    const reportDetails = document.getElementById('report-period-details');
    if (reportDetails) reportDetails.innerHTML = `
      <div class="report-line"><span>Vendas (receita)</span><strong>${this.formatCurrency(totalRevenue)}</strong></div>
      <div class="report-line"><span>Custos dos produtos vendidos</span><strong>− ${this.formatCurrency(totalCost)}</strong></div>
      <div class="report-line"><span>Taxas</span><strong>− ${this.formatCurrency(totalFees)}</strong></div>
      <div class="report-line"><span>Lucro das vendas</span><strong>${this.formatCurrency(salesProfit)}</strong></div>
      <div class="report-line"><span>Aluguéis registrados</span><strong>${this.formatCurrency(rentalRevenue)}</strong></div>
      <div class="report-line"><span>Perdas de estoque</span><strong>− ${this.formatCurrency(stockLosses)}</strong></div>
      <div class="report-line"><span>Perdas de itens alugáveis</span><strong>− ${this.formatCurrency(rentalLossValue)}</strong></div>
      <div class="report-line"><span>Dívidas marcadas como não pagas</span><strong>− ${this.formatCurrency(unpaid)}</strong></div>
      <div class="report-line report-final${netProfit < 0 ? ' negative' : ''}"><span>Resultado final do período</span><strong>${this.formatCurrency(netProfit)}</strong></div>`;

    document.getElementById('report-stock-purchases').textContent = this.formatCurrency(stockInvestment);
    document.getElementById('report-rental-investment').textContent = this.formatCurrency(rentalInvestment);

    this.renderProfitChart(filtered, startDate, endDate);
    this.renderProductProfitability(filtered);
  }

  renderProfitChart(sales, startDate, endDate) {
    const canvas = document.getElementById('profitChart');
    if (!canvas || typeof Chart === 'undefined') return;

    if (this.charts.profit) this.charts.profit.destroy();

    // Group by day
    const dailyData = {};
    const diffDays = Math.ceil((endDate - startDate) / (1000 * 60 * 60 * 24));

    if (diffDays <= 31) {
      for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
        dailyData[d.toLocaleDateString('pt-BR')] = { revenue: 0, profit: 0 };
      }
    }

    sales.forEach(s => {
      const key = new Date(s.date).toLocaleDateString('pt-BR');
      if (!dailyData[key]) dailyData[key] = { revenue: 0, profit: 0 };
      dailyData[key].revenue += s.total;
      dailyData[key].profit += s.profit;
    });

    const sortedKeys = Object.keys(dailyData).sort((a, b) => {
      const [da, ma, ya] = a.split('/');
      const [db, mb, yb] = b.split('/');
      return new Date(ya, ma - 1, da) - new Date(yb, mb - 1, db);
    });

    const labels = sortedKeys.map(k => k.substring(0, 5));

    this.charts.profit = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Receita (R$)',
            data: sortedKeys.map(k => dailyData[k].revenue),
            backgroundColor: 'rgba(139, 92, 246, 0.7)',
            borderRadius: 6
          },
          {
            label: 'Lucro (R$)',
            data: sortedKeys.map(k => dailyData[k].profit),
            backgroundColor: 'rgba(16, 185, 129, 0.7)',
            borderRadius: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: {
          tooltip: {
            callbacks: {
              label: (ctx) => ctx.dataset.label + ': R$ ' + ctx.parsed.y.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: 'rgba(148, 163, 184, 0.08)' },
            ticks: { callback: v => 'R$ ' + v.toLocaleString('pt-BR') }
          },
          x: { grid: { display: false } }
        }
      }
    });
  }

  renderProductProfitability(sales) {
    const tbody = document.getElementById('product-profitability-table-body');
    if (!tbody) return;

    const stats = {};

    sales.forEach(s => {
      if (!stats[s.productId]) {
        stats[s.productId] = { name: s.productName, qty: 0, revenue: 0, cost: 0, fees: 0 };
      }
      stats[s.productId].qty += s.quantity;
      stats[s.productId].revenue += s.total;
      stats[s.productId].cost += s.costPrice * s.quantity;
      stats[s.productId].fees += s.feeAmount || (s.total * ((s.fee || 0) / 100));
    });

    const arr = Object.values(stats).sort((a, b) => (b.revenue - b.cost - b.fees) - (a.revenue - a.cost - a.fees));

    if (arr.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Nenhum dado para o período selecionado.</td></tr>';
      return;
    }

    tbody.innerHTML = arr.map(s => {
      const profit = s.revenue - s.cost - s.fees;
      const margin = s.revenue > 0 ? ((profit / s.revenue) * 100).toFixed(1) : '0.0';

      return `
        <tr>
          <td style="font-weight:600;color:var(--text-main);">${s.name}</td>
          <td style="text-align:center;">${s.qty}</td>
          <td>${this.formatCurrency(s.revenue)}</td>
          <td style="color:var(--accent-amber);">${this.formatCurrency(s.fees)}</td>
          <td style="font-weight:600;color:${profit >= 0 ? 'var(--accent-emerald)' : 'var(--accent-rose)'};">${this.formatCurrency(profit)}</td>
          <td style="color:${parseFloat(margin) >= 25 ? 'var(--accent-emerald)' : 'var(--accent-amber)'};">${margin}%</td>
        </tr>
      `;
    }).join('');
  }

  // ============ SEARCH ============

  handleSearch(term) {
    if (this.currentSection === 'products') {
      this.renderProductsTable(term);
    } else if (this.currentSection === 'sales') {
      this.renderSalesHistory(term);
    } else if (this.currentSection === 'watchlist') {
      this.renderWatchlistTable(term);
    } else if (this.currentSection === 'projects') {
      this.renderProjectsSection(term);
    } else if (term.length >= 2) {
      this.navigateTo('products');
      setTimeout(() => this.renderProductsTable(term), 50);
    }
  }

  // ============ TOAST NOTIFICATIONS ============

  showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = {
      success: 'check-circle',
      error: 'alert-circle',
      warning: 'alert-triangle'
    };

    toast.innerHTML = `
      <i data-lucide="${icons[type] || 'info'}" class="toast-icon"></i>
      <span>${message}</span>
    `;

    container.appendChild(toast);
    this.refreshIcons();

    // Auto remove after 3.5s
    setTimeout(() => {
      toast.classList.add('hiding');
      setTimeout(() => {
        if (container.contains(toast)) container.removeChild(toast);
      }, 300);
    }, 3500);
  }

  // ============ ANIMATION HELPERS ============

  animateValue(el, endValue) {
    const duration = 800;
    let start = null;
    const startVal = parseInt(el.textContent) || 0;

    const step = (timestamp) => {
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(startVal + (endValue - startVal) * ease);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  animateCurrency(el, endValue) {
    const duration = 900;
    let start = null;

    const step = (timestamp) => {
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      el.textContent = this.formatCurrency(endValue * ease);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ============ RENTAL SECTION ============

  loadRentalLosses(savedLosses) {
    this.rentalLosses = Array.isArray(savedLosses) ? savedLosses : [];
    // Backups antigos registravam perdas no catálogo ou no próprio aluguel.
    for (const product of this.rentalProducts) {
      const events = product.lossEvents || [];
      if (product.unitInvestment == null) {
        const rented = this.rentals.filter(r => r.productId === product.id && r.status !== 'closed').length;
        const lost = events.reduce((sum, event) => sum + event.quantity, 0);
        product.unitInvestment = (product.investment || 0) / Math.max(1, product.quantity + rented + lost);
      }
      for (const event of events) {
        this.recordRentalLoss(product, null, event.date, event.quantity);
      }
      delete product.lossEvents;
    }
    const recorded = new Set(this.rentalLosses.map(loss => loss.rentalId));
    for (const rental of this.rentals) {
      if (rental.status === 'lost' && !recorded.has(rental.id)) {
        const product = this.rentalProducts.find(p => p.id === rental.productId);
        this.recordRentalLoss(product, rental, rental.lostAt || rental.closedAt);
      }
    }
  }

  recordRentalLoss(product, rental, date, quantity = 1) {
    this.rentalLosses.push({
      productId: product?.id ?? rental.productId,
      name: product?.name ?? rental.productName,
      rentalId: rental?.id,
      client: rental?.client,
      date, quantity,
      unitCost: product?.unitInvestment ?? rental?.unitInvestment ?? null
    });
  }

  renderRentalLosses() {
    const tbody = document.getElementById('rental-losses-table-body');
    const losses = [...this.rentalLosses].sort((a, b) => new Date(b.date) - new Date(a.date));
    tbody.replaceChildren();
    if (!losses.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Nenhum item perdido.</td></tr>';
      return;
    }
    for (const loss of losses) {
      const row = tbody.insertRow();
      const value = loss.unitCost == null ? 'Sem valor registrado' : this.formatCurrency(loss.quantity * loss.unitCost);
      for (const text of [loss.name, loss.client || 'Estoque disponível', loss.quantity,
        loss.date ? new Date(loss.date).toLocaleDateString('pt-BR') : '—', value]) {
        row.insertCell().textContent = text;
      }
      const actions = row.insertCell();
      const rental = loss.rentalId && this.rentals.find(r => r.id === loss.rentalId);
      if (rental) {
        if (rental.accessData) {
          const access = document.createElement('button');
          access.className = 'btn-icon edit btn-view-rental-access';
          access.dataset.id = rental.id;
          access.title = 'Ver Chaves / Dados de Acesso';
          access.innerHTML = '<i data-lucide="key"></i>';
          actions.append(access);
        }
        const button = document.createElement('button');
        button.className = 'btn-icon delete btn-delete-rental';
        button.dataset.id = loss.rentalId;
        button.title = 'Apagar aluguel do histórico';
        button.innerHTML = '<i data-lucide="trash-2"></i>';
        actions.append(button);
      }
    }
    this.refreshIcons();
  }

  renderRentalSection() {
    this.renderRentalLosses();
    this.renderRentalProductsTable();
    this.renderRentalsTable();
    this.populateRentalProductSelect();
  }

  renderRentalProductsTable() {
    const tbody = document.getElementById('rental-products-table-body');
    if (!tbody) return;

    const lostIds = new Set(this.rentalLosses.map(loss => loss.productId));
    const products = this.rentalProducts.filter(p => p.quantity > 0 || !lostIds.has(p.id));
    if (products.length === 0) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty-state">Nenhum item para exibir.</td></tr>';
      return;
    }

    tbody.innerHTML = products.map(p => {
      const isAvailable = p.quantity > 0;
      const statusBadge = isAvailable
        ? `<span class="badge badge-success">${p.quantity} Disp.</span>`
        : `<span class="badge badge-danger">Indisponível</span>`;

      return `
        <tr>
          <td style="font-weight:600;color:var(--text-main);">${p.name}</td>
          <td>${p.category}</td>
          <td style="text-align:center;">${statusBadge}</td>
          <td>${this.formatCurrency(p.investment || 0)}</td>
          <td>${p.dailyRate > 0 ? this.formatCurrency(p.dailyRate) : '—'}</td>
          <td style="font-weight:600;color:var(--accent-emerald);">${p.weeklyRate > 0 ? this.formatCurrency(p.weeklyRate) : '—'}</td>
          <td style="font-weight:600;color:var(--accent-blue);">${p.monthlyRate > 0 ? this.formatCurrency(p.monthlyRate) : '—'}</td>
          <td>
            <button class="btn-icon view btn-view-rental-product-access" data-id="${p.id}" title="${p.accessData ? 'Ver Dados/Chaves' : 'Sem Dados Cadastrados'}" style="color:${p.accessData ? 'var(--accent-blue)' : 'var(--text-dim)'};">
              <i data-lucide="key" style="width:16px;height:16px;"></i>
            </button>
          </td>
          <td>
            <div class="actions-cell">
              <button class="btn-icon edit btn-edit-rental-product" data-id="${p.id}" title="Editar">
                <i data-lucide="edit-2" style="width:16px;height:16px;"></i>
              </button>
              <button type="button" class="btn-icon btn-mark-rental-product-lost" data-id="${p.id}" title="Marcar como perdido" aria-label="Marcar como perdido" ${isAvailable ? '' : 'disabled'}>
                <i data-lucide="triangle-alert" aria-hidden="true" style="color:var(--accent-amber);width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon delete btn-delete-rental-product" data-id="${p.id}" title="Excluir">
                <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  renderRentalsTable() {
    const tbody = document.getElementById('rentals-table-body');
    if (!tbody) return;

    const filter = document.getElementById('rental-status-filter')?.value || 'all';
    const now = new Date();

    let filtered = this.rentals.filter(r => r.status !== 'lost');

    // Compute status on the fly
    filtered.forEach(r => {
      if (r.status !== 'closed') {
        const endDate = new Date(r.endDate + 'T23:59:59');
        if (endDate < now) {
          r.computedStatus = 'expired';
        } else {
          r.computedStatus = 'active';
        }
      } else {
        r.computedStatus = 'closed';
      }
    });

    if (filter !== 'all') {
      filtered = filtered.filter(r => r.computedStatus === filter);
    }

    filtered.sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">Nenhum aluguel encontrado.</td></tr>';
      return;
    }

    const unitLabels = { day: 'Dia(s)', week: 'Semana(s)', month: 'Mês/Meses' };

    tbody.innerHTML = filtered.map(r => {
      let badgeHtml;
      if (r.computedStatus === 'active') {
        badgeHtml = '<span class="badge badge-success">Ativo</span>';
      } else if (r.computedStatus === 'expired') {
        badgeHtml = '<span class="badge badge-danger">Vencido</span>';
      } else {
        badgeHtml = '<span class="badge badge-secondary" style="background:rgba(255,255,255,0.08);color:var(--text-muted);">Encerrado</span>';
      }

      const hasAccess = !!r.accessData;
      const isClosed = r.computedStatus === 'closed';

      return `
        <tr style="${r.computedStatus === 'expired' ? 'background:rgba(244,63,94,0.04);' : isClosed ? 'opacity:0.65;' : ''}">
          <td style="font-weight:600;color:var(--text-main);">${r.productName}</td>
          <td>${r.client}</td>
          <td>${r.duration} ${unitLabels[r.durationUnit] || r.durationUnit}</td>
          <td>${this.formatShortDate(r.startDate)}</td>
          <td style="font-weight:600;color:${r.computedStatus === 'expired' ? 'var(--accent-rose)' : 'inherit'};">${this.formatShortDate(r.endDate)}</td>
          <td style="font-weight:600;color:var(--accent-emerald);">${this.formatCurrency(r.totalCharged)}</td>
          <td>${badgeHtml}</td>
          <td>
            <div class="actions-cell">
              ${hasAccess ? `
                <button class="btn-icon edit btn-view-rental-access" data-id="${r.id}" title="Ver Chaves / Dados de Acesso" style="color:var(--accent-blue);">
                  <i data-lucide="key" style="width:16px;height:16px;"></i>
                </button>
              ` : ''}
              ${!isClosed ? `
                <button class="btn-icon delete btn-close-rental" data-id="${r.id}" title="Encerrar Aluguel" style="color:var(--accent-amber);">
                  <i data-lucide="stop-circle" style="width:16px;height:16px;"></i>
                </button>
              ` : ''}
              ${isClosed ? `
                <button class="btn-icon delete btn-delete-rental" data-id="${r.id}" title="Apagar do histórico">
                  <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
                </button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  deleteRental(id) {
    const rental = this.rentals.find(item => item.id === id);
    if (!rental || !['closed', 'lost'].includes(rental.status)) return;
    if (!confirm(`Apagar do histórico o aluguel de "${rental.productName}" para ${rental.client}? Esta ação não pode ser desfeita.`)) return;

    this.rentals = this.rentals.filter(item => item.id !== id);
    this.saveData();
    this.renderRentalSection();
    this.showToast('Aluguel removido do histórico.', 'success');
  }

  openRentalProductModal(id = null) {
    const modal = document.getElementById('rental-product-modal');
    const title = document.getElementById('rental-product-modal-title');
    const form = document.getElementById('rental-product-form');
    const idField = document.getElementById('rental-product-id');

    form.reset();
    idField.value = '';

    if (id) {
      const p = this.rentalProducts.find(x => x.id === id);
      if (p) {
        title.textContent = 'Editar Item Alugável';
        idField.value = p.id;
        document.getElementById('rental-product-name').value = p.name;
        document.getElementById('rental-product-category').value = p.category;
        document.getElementById('rental-product-quantity').value = p.quantity;
        document.getElementById('rental-product-investment').value = p.investment || 0;
        document.getElementById('rental-product-daily-rate').value = p.dailyRate || 0;
        document.getElementById('rental-product-weekly-rate').value = p.weeklyRate || 0;
        document.getElementById('rental-product-monthly-rate').value = p.monthlyRate || 0;
        document.getElementById('rental-product-description').value = p.description || '';
        document.getElementById('rental-product-access-data').value = p.accessData || '';
      }
    } else {
      title.textContent = 'Cadastrar Item Alugável';
      document.getElementById('rental-product-quantity').value = 1;
      document.getElementById('rental-product-investment').value = 0;
      document.getElementById('rental-product-daily-rate').value = 0;
      document.getElementById('rental-product-weekly-rate').value = 0;
      document.getElementById('rental-product-monthly-rate').value = 0;
      document.getElementById('rental-product-access-data').value = '';
    }

    modal.classList.remove('hidden');
    this.refreshIcons();
  }

  handleRentalProductSubmit(e) {
    e.preventDefault();

    const id = document.getElementById('rental-product-id').value;
    const name = document.getElementById('rental-product-name').value.trim();
    const category = document.getElementById('rental-product-category').value;
    const quantity = parseInt(document.getElementById('rental-product-quantity').value) || 0;
    const investment = parseFloat(document.getElementById('rental-product-investment').value) || 0;
    const dailyRate = parseFloat(document.getElementById('rental-product-daily-rate').value) || 0;
    const weeklyRate = parseFloat(document.getElementById('rental-product-weekly-rate').value) || 0;
    const monthlyRate = parseFloat(document.getElementById('rental-product-monthly-rate').value) || 0;
    const description = document.getElementById('rental-product-description').value.trim();
    const accessData = document.getElementById('rental-product-access-data').value.trim();

    if (!name) return this.showToast('Nome do item é obrigatório.', 'error');
    if (quantity < 0) return this.showToast('Quantidade inválida.', 'error');

    const now = new Date().toISOString();

    if (id) {
      const index = this.rentalProducts.findIndex(p => p.id === id);
      if (index !== -1) {
        const previous = this.rentalProducts[index];
        let unitInvestment = previous.unitInvestment;
        if (previous.investment !== investment || previous.quantity !== quantity) {
          const rented = this.rentals.filter(r => r.productId === id && r.status === 'active').length;
          const lost = this.rentalLosses.filter(loss => loss.productId === id).reduce((sum, loss) => sum + loss.quantity, 0);
          unitInvestment = investment / Math.max(1, quantity + rented + lost);
        }
        this.rentalProducts[index] = {
          ...previous,
          unitInvestment,
          name, category, quantity, investment, dailyRate, weeklyRate, monthlyRate, description, accessData,
          updatedAt: now
        };
        this.showToast('Item alugável atualizado!', 'success');
      }
    } else {
      this.rentalProducts.push({
        unitInvestment: investment / Math.max(1, quantity),
        id: this.generateId(),
        name, category, quantity, investment, dailyRate, weeklyRate, monthlyRate, description, accessData,
        createdAt: now,
        updatedAt: now
      });
      this.showToast('Item alugável cadastrado!', 'success');
    }

    this.saveData();
    this.closeModal('rental-product-modal');
    this.renderRentalProductsTable();
    this.populateRentalProductSelect();
  }

  markRentalProductLost(id) {
    const product = this.rentalProducts.find(item => item.id === id);
    if (!product || !(product.quantity > 0)) return;
    if (!confirm(`Marcar uma unidade disponível de "${product.name}" como perdida?`)) return;

    product.quantity -= 1;
    product.updatedAt = new Date().toISOString();
    this.recordRentalLoss(product, null, product.updatedAt);
    this.saveData();
    this.renderRentalSection();
    this.showToast('Uma unidade do item alugável foi marcada como perdida.', 'warning');
  }

  deleteRentalProduct(id) {
    const p = this.rentalProducts.find(x => x.id === id);
    if (!p) return;
    if (!confirm(`Tem certeza que deseja excluir o item alugável "${p.name}"?`)) return;

    this.rentalProducts = this.rentalProducts.filter(x => x.id !== id);
    this.saveData();
    this.renderRentalProductsTable();
    this.populateRentalProductSelect();
    this.showToast('Item alugável excluído.', 'success');
  }

  populateRentalProductSelect() {
    const select = document.getElementById('rental-product-select');
    if (!select) return;

    const available = this.rentalProducts.filter(p => p.quantity > 0);

    select.innerHTML = '<option value="" disabled selected>Selecione um item</option>' +
      available.map(p => `<option value="${p.id}">${p.name} (${p.quantity} disp.)</option>`).join('');
  }

  openRentalModal() {
    this.populateRentalProductSelect();
    const modal = document.getElementById('rental-modal');
    const form = document.getElementById('rental-form');
    form.reset();

    const todayStr = new Date().toISOString().split('T')[0];
    document.getElementById('rental-start-date').value = todayStr;
    document.getElementById('rental-duration').value = 1;
    document.getElementById('rental-duration-unit').value = 'week';

    this.updateRentalPreview();

    modal.classList.remove('hidden');
    this.refreshIcons();
  }

  updateRentalPreview() {
    const productId = document.getElementById('rental-product-select')?.value;
    const duration = parseInt(document.getElementById('rental-duration')?.value) || 1;
    const unit = document.getElementById('rental-duration-unit')?.value || 'week';
    const startDateInput = document.getElementById('rental-start-date');
    const endDateInput = document.getElementById('rental-end-date');
    const totalInput = document.getElementById('rental-total-charged');

    const startDateStr = startDateInput?.value || new Date().toISOString().split('T')[0];
    const startDate = new Date(startDateStr + 'T00:00:00');

    // Calculate end date
    const endDate = new Date(startDate);
    if (unit === 'day') {
      endDate.setDate(endDate.getDate() + duration);
    } else if (unit === 'week') {
      endDate.setDate(endDate.getDate() + (duration * 7));
    } else if (unit === 'month') {
      endDate.setMonth(endDate.getMonth() + duration);
    }

    if (endDateInput) {
      endDateInput.value = endDate.toISOString().split('T')[0];
    }

    // Auto-calculate suggested rate & total
    const product = this.rentalProducts.find(p => p.id === productId);
    let rate = 0;
    if (product) {
      if (unit === 'day') rate = product.dailyRate || (product.weeklyRate ? product.weeklyRate / 7 : 0);
      else if (unit === 'week') rate = product.weeklyRate || (product.dailyRate ? product.dailyRate * 7 : 0);
      else if (unit === 'month') rate = product.monthlyRate || (product.weeklyRate ? product.weeklyRate * 4 : 0);
    }

    const calculatedTotal = rate * duration;
    if (totalInput) {
      totalInput.value = calculatedTotal > 0 ? calculatedTotal.toFixed(2) : '';
    }

    const previewRate = document.getElementById('rental-preview-rate');
    const previewTotal = document.getElementById('rental-preview-total');
    if (previewRate) previewRate.textContent = `${this.formatCurrency(rate)} / ${unit === 'day' ? 'dia' : unit === 'week' ? 'semana' : 'mês'}`;
    if (previewTotal) previewTotal.textContent = this.formatCurrency(parseFloat(totalInput?.value) || calculatedTotal);
  }

  handleRentalSubmit(e) {
    e.preventDefault();

    const productId = document.getElementById('rental-product-select').value;
    const client = document.getElementById('rental-client').value.trim();
    const duration = parseInt(document.getElementById('rental-duration').value) || 1;
    const durationUnit = document.getElementById('rental-duration-unit').value;
    const startDate = document.getElementById('rental-start-date').value;
    const endDate = document.getElementById('rental-end-date').value;
    const totalCharged = parseFloat(document.getElementById('rental-total-charged').value) || 0;
    const notes = document.getElementById('rental-notes').value.trim();

    if (!productId) return this.showToast('Selecione um item.', 'error');
    if (!client) return this.showToast('Informe o cliente.', 'error');
    if (!startDate || !endDate) return this.showToast('Informe as datas.', 'error');

    const productIndex = this.rentalProducts.findIndex(p => p.id === productId);
    if (productIndex === -1 || this.rentalProducts[productIndex].quantity <= 0) {
      return this.showToast('Item não disponível em estoque.', 'error');
    }

    const product = this.rentalProducts[productIndex];

    const rentalRecord = {
      unitInvestment: product.unitInvestment,
      id: this.generateId(),
      productId: product.id,
      productName: product.name,
      client,
      duration,
      durationUnit,
      startDate,
      endDate,
      totalCharged,
      notes,
      accessData: product.accessData || '',
      status: 'active',
      createdAt: new Date().toISOString()
    };

    // Decrease stock
    this.rentalProducts[productIndex].quantity -= 1;
    this.rentalProducts[productIndex].updatedAt = new Date().toISOString();

    this.rentals.unshift(rentalRecord);
    this.saveData();
    this.closeModal('rental-modal');
    this.renderRentalSection();
    this.showToast(`Aluguel registrado! Total: ${this.formatCurrency(totalCharged)}`, 'success');
  }

  openCloseRentalModal(id) {
    const rental = this.rentals.find(r => r.id === id);
    if (!rental || rental.status === 'closed') return;

    this.closeRentalTargetId = id;
    const nameEl = document.getElementById('close-rental-item-name');
    if (nameEl) nameEl.textContent = `${rental.productName} (Cliente: ${rental.client})`;

    const returnStockCheckbox = document.getElementById('rental-return-stock');
    if (returnStockCheckbox) returnStockCheckbox.checked = true;
    const lostCheckbox = document.getElementById('rental-mark-lost');
    if (lostCheckbox) lostCheckbox.checked = false;

    const modal = document.getElementById('close-rental-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  executeCloseRental() {
    if (!this.closeRentalTargetId) return;

    const rental = this.rentals.find(r => r.id === this.closeRentalTargetId);
    if (!rental || rental.status !== 'active') return;

    const lost = document.getElementById('rental-mark-lost')?.checked;
    rental.status = lost ? 'lost' : 'closed';
    rental.closedAt = new Date().toISOString();
    if (lost) {
      rental.lostAt = rental.closedAt;
      const product = this.rentalProducts.find(p => p.id === rental.productId);
      this.recordRentalLoss(product, rental, rental.closedAt);
    }

    const returnStock = !lost && document.getElementById('rental-return-stock')?.checked;
    if (returnStock) {
      const productIndex = this.rentalProducts.findIndex(p => p.id === rental.productId);
      if (productIndex !== -1) {
        this.rentalProducts[productIndex].quantity += 1;
        this.rentalProducts[productIndex].updatedAt = new Date().toISOString();
      }
    }

    this.closeRentalTargetId = null;
    this.saveData();
    this.closeModal('close-rental-modal');
    this.renderRentalSection();
    this.showToast(lost ? 'Item marcado como perdido; estoque não foi reposto.' : 'Aluguel encerrado.', 'success');
  }

  openRentalProductAccessModal(productId) {
    const product = this.rentalProducts.find(p => p.id === productId);
    if (!product) return;

    const nameEl = document.getElementById('access-modal-product-name');
    const contentEl = document.getElementById('access-modal-content');
    if (nameEl) nameEl.textContent = product.name;
    if (contentEl) contentEl.value = product.accessData || 'Nenhuma informação ou chave cadastrada para este item.';

    const modal = document.getElementById('access-data-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  openRentalAccessModal(rentalId) {
    const rental = this.rentals.find(r => r.id === rentalId);
    if (!rental) return;

    const nameEl = document.getElementById('access-modal-product-name');
    const contentEl = document.getElementById('access-modal-content');
    if (nameEl) nameEl.textContent = `${rental.productName} (Aluguel - ${rental.client})`;
    if (contentEl) contentEl.value = rental.accessData || 'Nenhuma informação ou chave registrada para este aluguel.';

    const modal = document.getElementById('access-data-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  // ============ LOANS SECTION ============

  renderLoansSection() {
    // Set default dates
    const today = new Date().toISOString().split('T')[0];
    const loanDateInput = document.getElementById('loan-date');
    if (loanDateInput && !loanDateInput.value) loanDateInput.value = today;

    const loanDueDateInput = document.getElementById('loan-due-date');
    if (loanDueDateInput && !loanDueDateInput.value) {
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      loanDueDateInput.value = nextMonth.toISOString().split('T')[0];
    }

    this.renderLoansTable();
    this.updateLoanPreview();
  }

  updateLoanPreview() {
    const amount = parseFloat(document.getElementById('loan-amount')?.value) || 0;
    const rate = parseFloat(document.getElementById('loan-interest-rate')?.value) || 0;

    const preview = document.getElementById('loan-preview');
    if (!preview) return;

    if (amount > 0) {
      preview.style.display = 'block';
      const interest = amount * (rate / 100);
      const total = amount + interest;

      document.getElementById('loan-preview-principal').textContent = this.formatCurrency(amount);
      document.getElementById('loan-preview-interest').textContent = rate > 0 ? `+ ${this.formatCurrency(interest)} (${rate}%)` : '+ R$ 0,00 (0%)';
      document.getElementById('loan-preview-total').textContent = this.formatCurrency(total);
    } else {
      preview.style.display = 'none';
    }
  }

  handleLoanSubmit(e) {
    e.preventDefault();

    const borrower = document.getElementById('loan-borrower').value.trim();
    const amount = parseFloat(document.getElementById('loan-amount').value) || 0;
    const interestRate = parseFloat(document.getElementById('loan-interest-rate').value) || 0;
    const loanDate = document.getElementById('loan-date').value;
    const dueDate = document.getElementById('loan-due-date').value;
    const notes = document.getElementById('loan-notes').value.trim();

    if (!borrower) return this.showToast('Informe para quem foi o empréstimo.', 'error');
    if (amount <= 0) return this.showToast('Informe um valor válido.', 'error');
    if (!loanDate || !dueDate) return this.showToast('Informe as datas.', 'error');

    const interestAmount = amount * (interestRate / 100);
    const totalToReceive = amount + interestAmount;

    const loan = {
      id: this.generateId(),
      borrower,
      amount,
      interestRate,
      interestAmount,
      totalToReceive,
      loanDate,
      dueDate,
      notes,
      status: 'open',
      createdAt: new Date().toISOString()
    };

    this.loans.unshift(loan);
    this.saveData();

    document.getElementById('new-loan-form').reset();
    document.getElementById('loan-preview').style.display = 'none';
    this.renderLoansSection();
    this.showToast(`Empréstimo registrado para ${borrower}!`, 'success');
  }

  renderLoansTable() {
    const tbody = document.getElementById('loans-table-body');
    if (!tbody) return;

    const now = new Date();

    // Compute status
    this.loans.forEach(l => {
      if (l.status === 'uncollectible') {
        l.computedStatus = 'uncollectible';
      } else if (l.status !== 'returned') {
        const dueDate = new Date(l.dueDate + 'T23:59:59');
        if (dueDate < now) {
          l.computedStatus = 'overdue';
        } else {
          l.computedStatus = 'open';
        }
      } else {
        l.computedStatus = 'returned';
      }
    });

    let totalRemainingOverall = 0;
    let openCount = 0;

    // Compute status and totals for each loan
    this.loans.forEach(l => {
      l.payments = l.payments || [];
      if (l.payments.length > 0) {
        l.amountPaid = l.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
      } else if (l.status === 'returned') {
        l.amountPaid = typeof l.amountReceived === 'number' ? l.amountReceived : l.totalToReceive;
      } else {
        l.amountPaid = l.amountPaid || 0;
      }

      l.remainingAmount = Math.max(0, l.totalToReceive - l.amountPaid);

      if (l.status === 'uncollectible') {
        l.computedStatus = 'uncollectible';
      } else if (l.remainingAmount <= 0.001) {
        l.computedStatus = 'returned';
      } else {
        openCount++;
        totalRemainingOverall += l.remainingAmount;
        const dueDate = new Date(l.dueDate + 'T23:59:59');
        if (dueDate < now) {
          l.computedStatus = 'overdue';
        } else if (l.amountPaid > 0) {
          l.computedStatus = 'partial';
        } else {
          l.computedStatus = 'open';
        }
      }
    });

    const badge = document.getElementById('loans-open-badge');
    if (badge) {
      if (openCount > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = `${openCount} em aberto • Saldo Restante: ${this.formatCurrency(totalRemainingOverall)}`;
      } else {
        badge.style.display = 'none';
      }
    }

    const showCompleted = document.querySelector('input[name="loan-status"]:checked').value === 'completed';
    const visibleLoans = this.loans.filter(loan => {
      const completed = loan.computedStatus === 'returned' || loan.computedStatus === 'uncollectible';
      return completed === showCompleted;
    });

    if (!visibleLoans.length) {
      const message = showCompleted ? 'Nenhum empréstimo concluído.' : 'Nenhum empréstimo em atividade.';
      tbody.innerHTML = `<tr><td colspan="10" class="empty-state">${message}</td></tr>`;
      return;
    }

    tbody.innerHTML = visibleLoans.map(l => {
      let badgeHtml;
      if (l.computedStatus === 'returned') {
        badgeHtml = '<span class="badge badge-success">Quitado</span>';
      } else if (l.computedStatus === 'uncollectible') {
        badgeHtml = '<span class="badge badge-danger">Não pago</span>';
      } else if (l.computedStatus === 'overdue') {
        badgeHtml = '<span class="badge badge-danger">Vencido</span>';
      } else if (l.computedStatus === 'partial') {
        const pct = Math.min(100, Math.round((l.amountPaid / l.totalToReceive) * 100));
        badgeHtml = `<span class="badge badge-blue">Pago ${pct}%</span>`;
      } else {
        badgeHtml = '<span class="badge badge-warning">Em Aberto</span>';
      }

      const isReturned = l.computedStatus === 'returned';

      return `
        <tr style="${l.computedStatus === 'overdue' ? 'background:rgba(244,63,94,0.04);' : isReturned ? 'opacity:0.65;' : ''}">
          <td>
            <div style="font-weight:600;color:var(--text-main);">${l.borrower}</div>
            ${l.notes ? `<div style="font-size:0.75rem;color:var(--text-dim);margin-top:2px;">${l.notes}</div>` : ''}
          </td>
          <td style="font-weight:600;">${this.formatCurrency(l.amount)}</td>
          <td style="text-align:center;color:${l.interestRate > 0 ? 'var(--accent-amber)' : 'var(--text-dim)'};">${l.interestRate > 0 ? l.interestRate + '%' : '—'}</td>
          <td style="font-weight:600;">${this.formatCurrency(l.totalToReceive)}</td>
          <td style="font-weight:600;color:${l.amountPaid > 0 ? 'var(--accent-emerald)' : 'var(--text-dim)'};">${this.formatCurrency(l.amountPaid || 0)}</td>
          <td style="font-weight:600;color:${l.remainingAmount > 0 ? 'var(--accent-rose)' : 'var(--accent-emerald)'};">${this.formatCurrency(l.remainingAmount || 0)}</td>
          <td>${this.formatShortDate(l.loanDate)}</td>
          <td style="font-weight:600;color:${l.computedStatus === 'overdue' ? 'var(--accent-rose)' : 'inherit'};">${this.formatShortDate(l.dueDate)}</td>
          <td>${badgeHtml}</td>
          <td>
            <div class="actions-cell">
              ${l.status !== 'uncollectible' ? `<button class="btn-icon view btn-pay-loan" data-id="${l.id}" title="${isReturned ? 'Ver Histórico de Pagamentos' : 'Pagar / Abater Valor'}" style="color:${isReturned ? 'var(--accent-blue)' : 'var(--accent-emerald)'};">
                <i data-lucide="${isReturned ? 'receipt' : 'hand-coins'}" style="width:16px;height:16px;"></i>
              </button>` : ''}
              ${l.status !== 'uncollectible' && !isReturned ? `<button class="btn-icon delete btn-mark-loan-uncollectible" data-id="${l.id}" title="Marcar como não pago"><i data-lucide="triangle-alert" style="width:16px;height:16px;"></i></button>` : ''}
              <button class="btn-icon view btn-increase-loan" data-id="${l.id}" title="Aumentar dívida">
                <i data-lucide="circle-plus" style="width:16px;height:16px;"></i>
              </button>
              <button class="btn-icon delete btn-delete-loan" data-id="${l.id}" title="Excluir Empréstimo">
                <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    this.refreshIcons();
  }

  openLoanPaymentModal(id) {
    const loan = this.loans.find(l => l.id === id);
    if (!loan) return;

    this.loanPaymentTargetId = id;
    loan.payments = loan.payments || [];

    const amountPaid = loan.payments.length > 0
      ? loan.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
      : (loan.status === 'returned' ? (loan.amountReceived || loan.totalToReceive) : (loan.amountPaid || 0));

    const remainingAmount = Math.max(0, loan.totalToReceive - amountPaid);

    // Update modal summary numbers
    const borrowerEl = document.getElementById('loan-pay-borrower');
    const totalDueEl = document.getElementById('loan-pay-total-due');
    const alreadyPaidEl = document.getElementById('loan-pay-already-paid');
    const remainingEl = document.getElementById('loan-pay-remaining');

    if (borrowerEl) borrowerEl.textContent = loan.borrower;
    if (totalDueEl) totalDueEl.textContent = this.formatCurrency(loan.totalToReceive);
    if (alreadyPaidEl) alreadyPaidEl.textContent = this.formatCurrency(amountPaid);
    if (remainingEl) remainingEl.textContent = this.formatCurrency(remainingAmount);

    // Form fields
    const amountInput = document.getElementById('loan-payment-amount');
    const dateInput = document.getElementById('loan-payment-date');
    const noteInput = document.getElementById('loan-payment-note');

    if (amountInput) {
      amountInput.value = remainingAmount > 0 ? remainingAmount.toFixed(2) : '';
    }
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];
    if (noteInput) noteInput.value = '';

    // Render payments history list
    this.renderLoanPaymentsList(loan);

    const modal = document.getElementById('loan-payment-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  renderLoanPaymentsList(loan) {
    const container = document.getElementById('loan-payments-history-list');
    if (!container) return;

    const history = [
      ...(loan.payments || []).map(payment => ({ ...payment, type: 'payment' })),
      ...(loan.debtIncreases || []).map(increase => ({ ...increase, type: 'increase' }))
    ].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.createdAt || '').localeCompare(b.createdAt || ''));

    if (history.length === 0) {
      container.innerHTML = '<div style="font-size:0.8rem;color:var(--text-dim);text-align:center;padding:8px;">Nenhuma movimentação registrada ainda.</div>';
      return;
    }

    container.innerHTML = history.map(entry => entry.type === 'increase' ? `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.06);font-size:0.85rem;">
        <div>
          <span style="font-weight:600;color:var(--accent-amber);">+ ${this.formatCurrency(entry.amount)}</span>
          <span style="color:var(--text-muted);margin-left:8px;">Acréscimo na dívida</span>
          <span style="color:var(--text-dim);font-size:0.75rem;margin-left:8px;">${this.formatShortDate(entry.date)}</span>
        </div>
      </div>
    ` : `
      <div style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-bottom:1px solid rgba(255,255,255,0.06);font-size:0.85rem;">
        <div>
          <span style="font-weight:600;color:var(--accent-emerald);">${this.formatCurrency(entry.amount)}</span>
          <span style="color:var(--text-dim);font-size:0.75rem;margin-left:8px;">${this.formatShortDate(entry.date)}</span>
          ${entry.note ? `<div style="font-size:0.75rem;color:var(--text-muted);margin-top:2px;">${entry.note}</div>` : ''}
        </div>
        <button type="button" class="btn-icon delete btn-delete-payment" data-loan-id="${loan.id}" data-payment-id="${entry.id}" title="Remover este pagamento" style="padding:2px;width:24px;height:24px;">
          <i data-lucide="x" style="width:14px;height:14px;"></i>
        </button>
      </div>
    `).join('');

    this.refreshIcons();
  }

  openLoanIncreaseModal(id) {
    const loan = this.loans.find(l => l.id === id);
    if (!loan) return;

    this.loanIncreaseTargetId = id;
    const borrowerEl = document.getElementById('loan-increase-borrower');
    const amountInput = document.getElementById('loan-increase-amount');
    const dateInput = document.getElementById('loan-increase-date');

    if (borrowerEl) borrowerEl.textContent = loan.borrower;
    if (amountInput) amountInput.value = '';
    if (dateInput) dateInput.value = new Date().toISOString().split('T')[0];

    const modal = document.getElementById('loan-increase-modal');
    if (modal) modal.classList.remove('hidden');
    this.refreshIcons();
  }

  handleLoanIncreaseSubmit(e) {
    e.preventDefault();

    if (!this.loanIncreaseTargetId) return;
    const loan = this.loans.find(l => l.id === this.loanIncreaseTargetId);
    if (!loan) return;

    const increaseAmount = parseFloat(document.getElementById('loan-increase-amount')?.value) || 0;
    const increaseDate = document.getElementById('loan-increase-date')?.value;

    if (!Number.isFinite(increaseAmount) || increaseAmount <= 0) {
      return this.showToast('Informe um valor válido para aumentar a dívida.', 'error');
    }
    if (!increaseDate) return this.showToast('Informe a data do acréscimo.', 'error');

    const amountPaid = loan.payments?.length
      ? loan.payments.reduce((sum, payment) => sum + (parseFloat(payment.amount) || 0), 0)
      : (loan.status === 'returned'
        ? (typeof loan.amountReceived === 'number' ? loan.amountReceived : loan.totalToReceive)
        : (loan.amountPaid || 0));

    loan.debtIncreases = loan.debtIncreases || [];
    loan.debtIncreases.push({
      id: this.generateId(),
      amount: increaseAmount,
      date: increaseDate,
      createdAt: new Date().toISOString()
    });
    loan.totalToReceive += increaseAmount;
    loan.amountPaid = amountPaid;
    loan.remainingAmount = Math.max(0, loan.totalToReceive - amountPaid);
    loan.status = amountPaid > 0 ? 'partial' : 'open';
    delete loan.actualReturnDate;
    delete loan.returnedAt;

    this.saveData();
    this.closeModal('loan-increase-modal');
    this.renderLoansTable();
    this.showToast(`Dívida de ${loan.borrower} aumentada em ${this.formatCurrency(increaseAmount)}.`, 'success');
  }

  handleLoanPaymentSubmit(e) {
    e.preventDefault();

    if (!this.loanPaymentTargetId) return;
    const loan = this.loans.find(l => l.id === this.loanPaymentTargetId);
    if (!loan) return;

    const paymentAmount = parseFloat(document.getElementById('loan-payment-amount')?.value) || 0;
    const paymentDate = document.getElementById('loan-payment-date')?.value || new Date().toISOString().split('T')[0];
    const paymentNote = document.getElementById('loan-payment-note')?.value.trim() || '';

    if (paymentAmount <= 0) {
      return this.showToast('Informe um valor de pagamento válido.', 'error');
    }

    loan.payments = loan.payments || [];
    loan.payments.push({
      id: this.generateId(),
      amount: paymentAmount,
      date: paymentDate,
      note: paymentNote,
      createdAt: new Date().toISOString()
    });

    loan.amountPaid = loan.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    loan.remainingAmount = Math.max(0, loan.totalToReceive - loan.amountPaid);

    if (loan.remainingAmount <= 0.001) {
      loan.status = 'returned';
      loan.actualReturnDate = paymentDate;
      loan.returnedAt = new Date().toISOString();
      this.showToast(`Empréstimo de ${loan.borrower} quitado com sucesso!`, 'success');
    } else {
      loan.status = 'partial';
      this.showToast(`Pagamento de ${this.formatCurrency(paymentAmount)} registrado! Saldo restante: ${this.formatCurrency(loan.remainingAmount)}`, 'success');
    }

    this.saveData();
    this.closeModal('loan-payment-modal');
    this.renderLoansTable();
  }

  deleteLoanPayment(loanId, paymentId) {
    const loan = this.loans.find(l => l.id === loanId);
    if (!loan || !loan.payments) return;

    if (!confirm('Deseja remover este registro de pagamento?')) return;

    loan.payments = loan.payments.filter(p => p.id !== paymentId);
    loan.amountPaid = loan.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    loan.remainingAmount = Math.max(0, loan.totalToReceive - loan.amountPaid);

    if (loan.remainingAmount <= 0.001 && loan.amountPaid > 0) {
      loan.status = 'returned';
    } else if (loan.amountPaid > 0) {
      loan.status = 'partial';
    } else {
      loan.status = 'open';
    }

    this.saveData();
    this.openLoanPaymentModal(loanId);
    this.renderLoansTable();
    this.showToast('Pagamento removido.', 'success');
  }

  deleteLoan(id) {
    const loan = this.loans.find(l => l.id === id);
    if (!loan) return;
    if (!confirm(`Tem certeza que deseja excluir o empréstimo para "${loan.borrower}"?`)) return;

    this.loans = this.loans.filter(l => l.id !== id);
    this.saveData();
    this.renderLoansTable();
    this.showToast('Empréstimo excluído.', 'success');
  }

  formatShortDate(isoOrDateStr) {
    if (!isoOrDateStr) return '—';
    const parts = isoOrDateStr.split('T')[0].split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    const d = new Date(isoOrDateStr);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  // ============ UTILITY FUNCTIONS ============

  generateId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  generateCode() {
    let max = 0;
    this.products.forEach(p => {
      const num = parseInt(p.code.replace('PRD-', ''));
      if (!isNaN(num) && num > max) max = num;
    });
    return `PRD-${(max + 1).toString().padStart(3, '0')}`;
  }

  formatCurrency(value) {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(value);
  }

  formatDate(isoString) {
    const d = new Date(isoString);
    return d.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  refreshIcons() {
    if (window.lucide) {
      try { lucide.createIcons(); } catch (e) { /* ignore */ }
    }
  }
}

// ============ BOOTSTRAP ============
document.addEventListener('DOMContentLoaded', () => {
  window.app = new InventoryApp();
});

import { adminOnlyAction } from '../middleware/permissions.js'; // SEC-017
import { Product, Category, Brand, Review, User, Model, Order, sequelize, Sequelize } from '../models/index.js';
import { generateProductSlug } from '../utils/slugGenerator.js';
import { deleteImages, toUploadPublicId } from '../middleware/upload.js';
import { processProductImage, deleteFile } from '../utils/imageProcessor.js';
import { parseStock } from '../utils/stockService.js';
import { normalizeStockMap, checkPricing, PRODUCT_READONLY_FIELDS } from '../utils/productValidation.js';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getPagination, getPaginationFor, isStaff } from '../utils/pagination.js';
import { createTtlCache } from '../utils/ttlCache.js'; // PERF-002

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * @desc    Get all products with filters including subcategory
 * @route   GET /api/products
 * @access  Public
 */
// PERF-002: filter facets (price range, subcategories) and the admin statistics change rarely, so they are kept for a few minutes
const facetCache = createTtlCache({ ttlMs: 5 * 60 * 1000, maxEntries: 300 });
const statsCache = createTtlCache({ ttlMs: 60 * 1000, maxEntries: 5 });
export const _productCaches = { facetCache, statsCache }; // tests
/** after any product write the listing facets and admin statistics are recomputed on the next request */
const invalidateProductCaches = () => { facetCache.clear(); statsCache.clear(); };

// escape % and _ so a search text is always taken literally by LIKE
const likeEscape = (s) => String(s).replace(/[\\%_]/g, (ch) => '\\' + ch);

export const getProducts = async (req, res) => {
  try {
    const {
      categoryId,
      categorySlug,
      subcategory, // Changed from subcategoryId to subcategory (string)
      brandId,
      minPrice,
      maxPrice,
      search,
      sortBy = 'created_at',
      sortOrder = 'desc',
      availability,
      isFeatured,
      isBestSeller,
      isDealOfTheDay,
      includeInactive,
      includeStats
    } = req.query;

    const { page, limit, offset } = getPaginationFor(req, 20); // PERF-001: capped page size

    // PERF-002: only staff may ask for deactivated products or the statistics (anonymous callers got both before: the statistics
    // loaded every product row, and deactivated products were exposed)
    const staff = isStaff(req.user);
    const wantInactive = includeInactive === 'true' && staff;
    const wantStats = includeStats === 'true' && staff;

    // Build where clause
    // includeInactive=true is used by the admin to fetch all products regardless of active status
    const where = wantInactive ? {} : { isActive: true };

    // Allow filtering by category by id or slug
    if (categoryId) where.categoryId = categoryId;
    if (categorySlug) {
      const cat = await Category.findOne({ where: { slug: categorySlug, isActive: true } });
      if (cat) where.categoryId = cat.id;
    }
    if (subcategory) where.subcategory = subcategory; // Changed to string filter
    if (brandId) where.brandId = brandId;
    if (availability !== undefined) where.availability = availability === 'true';
    if (isFeatured !== undefined) where.isFeatured = isFeatured === 'true';

    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price[Sequelize.Op.gte] = parseFloat(minPrice);
      if (maxPrice) where.price[Sequelize.Op.lte] = parseFloat(maxPrice);
    }

    // Compute global price range (cached 5 minutes per filter combination)
    const facetBase = JSON.stringify({ categoryId, categorySlug, subcategory, brandId, minPrice, maxPrice, availability, isFeatured, wantInactive });
    const priceRangeResult = await facetCache.wrap('price:' + facetBase, () => Product.findOne({
      where,
      attributes: [
        [Sequelize.fn('MIN', Sequelize.col('price')), 'minPrice'],
        [Sequelize.fn('MAX', Sequelize.col('price')), 'maxPrice']
      ],
      raw: true
    }));
    const computedMinPrice = priceRangeResult ? parseFloat(priceRangeResult.minPrice || 0) : 0;
    const computedMaxPrice = priceRangeResult ? parseFloat(priceRangeResult.maxPrice || 0) : 0;

    // PERF-002: the search text is trimmed, limited to 100 characters, must have at least 2 characters (a single letter matched
    // almost every product through 9 leading-wildcard LIKEs) and its % and _ are taken literally
    const searchText = typeof search === 'string' ? search.trim().slice(0, 100) : '';
    if (searchText.length >= 2) {
      const searchLower = searchText.toLowerCase();
      const likeText = likeEscape(searchText);

      // Keyword mapping for better results
      const keywordMap = {
        'tv': ['tv', 'television', 'smart tv', 'led'],
        'fridge': ['fridge', 'refrigerator', 'freezer'],
        'ac': ['ac', 'air conditioner', 'cooling'],
        'washing': ['washing machine', 'washer', 'laundry'],
        'mobile': ['mobile', 'phone', 'smartphone'],
        'laptop': ['laptop', 'notebook', 'computer']
      };

      // Check if search term matches any keyword key
      let searchTerms = [searchLower];
      Object.keys(keywordMap).forEach(key => {
        if (searchLower.includes(key) || key.includes(searchLower)) {
          searchTerms = [...searchTerms, ...keywordMap[key]];
        }
      });

      // Remove duplicates
      searchTerms = [...new Set(searchTerms)];

      // Build complex OR query
      where[Sequelize.Op.or] = [
        { name: { [Sequelize.Op.like]: `%${likeText}%` } },
        { code: { [Sequelize.Op.like]: `%${likeText}%` } },
        { description: { [Sequelize.Op.like]: `%${likeText}%` } },
        { sku: { [Sequelize.Op.like]: `%${likeText}%` } },
        { variant: { [Sequelize.Op.like]: `%${likeText}%` } },
        { subcategory: { [Sequelize.Op.like]: `%${likeText}%` } },
        Sequelize.where(Sequelize.cast(Sequelize.col('Product.keywords'), 'CHAR'), { [Sequelize.Op.like]: `%${likeText}%` }),
        { '$category.name$': { [Sequelize.Op.like]: `%${likeText}%` } },
        { '$brand.name$': { [Sequelize.Op.like]: `%${likeText}%` } }
      ];

      // Add mapped keywords to search if any
      if (searchTerms.length > 1) {
        // This is a simplified approach. For full keyword expansion, we might strictly OR them all.
        // But merging them into the existing OR array is cleaner.
        // Let's iterate and add simple name matches for mapped terms
        searchTerms.forEach(term => {
          if (term !== searchLower) {
            const likeTerm = likeEscape(term);
            where[Sequelize.Op.or].push({ name: { [Sequelize.Op.like]: `%${likeTerm}%` } });
            where[Sequelize.Op.or].push({ description: { [Sequelize.Op.like]: `%${likeTerm}%` } });
            where[Sequelize.Op.or].push({ subcategory: { [Sequelize.Op.like]: `%${likeTerm}%` } });
          }
        });
      }
    }

    // Validate sort field
    const allowedSortFields = [
      'name', 'price', 'rating', 'created_at', 'updatedAt',
      'discountPercentage', 'stock'
    ];
    const validSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'created_at';
    const validSortOrder = ['asc', 'desc'].includes(sortOrder.toLowerCase())
      ? sortOrder.toLowerCase()
      : 'desc';

    const { count, rows: products } = await Product.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [[validSortBy, validSortOrder]],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug', 'subcategories'],
          required: false // Left join to ensuring we don't filter out if not matched, but we are filtering in WHERE so this might need adjustment if using top level OR
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug'],
          required: false
        },
        {
          model: User,
          as: 'seller',
          attributes: ['id', 'name', 'slug']
        }
      ],
      // Add distinct to prevent duplicates from joins if using hasMany (not the case here usually but good practice)
      distinct: true
    });

    // Get unique subcategories for the filtered products
    const uniqueSubcategories = await facetCache.wrap('subs:' + facetBase + '|' + (searchText.length >= 2 ? searchText.toLowerCase() : ''), () => Product.findAll({
      where,
      include: [
        { model: Category, as: 'category', attributes: [] },
        { model: Brand, as: 'brand', attributes: [] }
      ],
      attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('subcategory')), 'subcategory']],
      raw: true
    }).then(results => results.filter(r => r.subcategory).map(r => r.subcategory)));

    let adminStats = null;
    if (wantStats) {
      // PERF-002: counted in SQL (one query) and kept 60 seconds; only the stock column of every product is read for "out of stock"
      adminStats = await statsCache.wrap('adminStats', async () => {
        const counts = await Product.findOne({
          attributes: [
            [Sequelize.fn('COUNT', Sequelize.col('id')), 'total'],
            [Sequelize.fn('SUM', Sequelize.col('is_active')), 'active'],
            [Sequelize.fn('SUM', Sequelize.col('is_featured')), 'featured'],
            [Sequelize.fn('SUM', Sequelize.col('isBestSeller')), 'bestSellers'],
            [Sequelize.fn('SUM', Sequelize.col('isDealOfTheDay')), 'dealOfDay']
          ],
          raw: true
        });
        const stockRows = await Product.findAll({ attributes: ['stock'], raw: true });

        // LOG-019: stock is stored as { colour: quantity } (the old code looked for stock.options[], which never exists, so every
        // product was counted as out of stock). The legacy { options: [{ quantity }] } shape is still understood.
        const totalStockOf = (rawStock) => {
          const s = parseStock(rawStock);
          if (Array.isArray(s.options)) return s.options.reduce((sum, opt) => sum + (parseInt(opt && opt.quantity) || 0), 0);
          return Object.values(s).reduce((sum, qty) => sum + (Number(qty) > 0 ? Number(qty) : 0), 0);
        };
        const outOfStock = stockRows.filter((p) => totalStockOf(p.stock) <= 0).length;

        return {
          total: Number(counts.total) || 0,
          active: Number(counts.active) || 0,
          featured: Number(counts.featured) || 0,
          bestSellers: Number(counts.bestSellers) || 0,
          dealOfDay: Number(counts.dealOfDay) || 0,
          outOfStock
        };
      });
    }

    res.status(200).json({
      success: true,
      data: {
        products,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        },
        adminStats,
        filters: {
          categoryId,
          categorySlug,
          subcategory, // Changed
          brandId,
          minPrice,
          maxPrice,
          search,
          availability,
          isFeatured,
          computedMinPrice,
          computedMaxPrice,
          availableSubcategories: uniqueSubcategories
        }
      }
    });
  } catch (error) {
    console.error('Get products error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching products'
    });
  }
};
// Add these functions right after your getProducts function

export const getProduct = async (req, res) => {
  try {
    const { identifier } = req.params;

    // Check if identifier is numeric ID or slug
    const where = { isActive: true };
    const isNumeric = !isNaN(identifier);

    if (isNumeric) {
      where.id = parseInt(identifier);
    } else {
      where.slug = identifier;
    }

    const product = await Product.findOne({
      where,
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug', 'subcategories']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: User,
          as: 'seller',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Clean up description if it contains error messages
    let cleanDescription = product.description;
    if (cleanDescription) {
      // Check if description contains error messages
      if (cleanDescription.includes('{"success":false')) {
        try {
          // Try to parse as JSON
          const jsonStart = cleanDescription.indexOf('{');
          if (jsonStart !== -1) {
            // Extract just the description part if it's mixed
            const possibleJson = cleanDescription.substring(jsonStart);
            const parsed = JSON.parse(possibleJson);
            if (parsed.success === false) {
              // If it's an error JSON, clear the description
              cleanDescription = null;
            }
          }
        } catch (error) {
          // If parsing fails, keep as is but log
          console.log('Could not parse description as JSON:', error.message);
        }
      }
    }

    // Get related reviews
    const reviews = await Review.findAll({
      // LOG-014: only published reviews (same rule as the rating / statistics); hidden ones stay off the page
      where: { productId: product.id, isActive: true, isApproved: true },
      attributes: ['id', 'rating', 'comment', 'helpfulCount', 'created_at'],
      include: [{
        model: User,
        as: 'user',
        attributes: ['id', 'name']
      }],
      order: [['created_at', 'DESC']],
      limit: 20
    });

    // Get related products (same category and brand)
    const relatedProducts = await Product.findAll({
      where: {
        categoryId: product.categoryId,
        brandId: product.brandId,
        id: { [Sequelize.Op.ne]: product.id },
        isActive: true,
        availability: true
      },
      limit: 4,
      order: [['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    // Prepare product data with cleaned description
    const productData = {
      ...product.toJSON(),
      description: cleanDescription,
      reviews,
      // Use the model's stored rating and totalReviews
      rating: product.rating || 0,
      totalReviews: product.totalReviews || 0,
      relatedProducts
    };

    res.status(200).json({
      success: true,
      data: productData
    });
  } catch (error) {
    console.error('Get product error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching product'
    });
  }
};

/**
 * @desc    Get products by category slug
 * @route   GET /api/products/category/:categorySlug
 * @access  Public
 */
export const getProductsByCategory = async (req, res) => {
  try {
    const { categorySlug } = req.params;
    const {
      subcategory,
      brandId,
      minPrice,
      maxPrice,
      sortBy = 'created_at',
      sortOrder = 'desc',
      availability,
      isBestSeller,      // LOG-018: were referenced below but never read → every call returned 500
      isDealOfTheDay
    } = req.query;

    // SEC-006: search must be a plain string (arrays/objects from ?search[]=… are ignored), bounded length
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';

    const { page, limit, offset } = getPagination(req.query, { defaultLimit: 20 }); // PERF-001: capped page size

    // Find category by slug
    const category = await Category.findOne({
      where: { slug: categorySlug, isActive: true }
    });

    if (!category) {
      return res.status(404).json({
        success: false,
        message: 'Category not found'
      });
    }

    // Build where clause
    const where = {
      categoryId: category.id,
      isActive: true
    };

    if (subcategory) where.subcategory = subcategory;
    if (brandId) where.brandId = brandId;
    if (availability !== undefined) where.availability = availability === 'true';
    if (isBestSeller !== undefined) where.isBestSeller = isBestSeller === 'true';
    if (isDealOfTheDay !== undefined) where.isDealOfTheDay = isDealOfTheDay === 'true';

    if (minPrice || maxPrice) {
      where.price = {};
      if (minPrice) where.price[Sequelize.Op.gte] = parseFloat(minPrice);
      if (maxPrice) where.price[Sequelize.Op.lte] = parseFloat(maxPrice);
    }

    if (search) {
      const searchLower = search.toLowerCase().trim();

      // Keyword mapping for better results
      const keywordMap = {
        'tv': ['tv', 'television', 'smart tv', 'led'],
        'fridge': ['fridge', 'refrigerator', 'freezer'],
        'ac': ['ac', 'air conditioner', 'cooling'],
        'washing': ['washing machine', 'washer', 'laundry'],
        'mobile': ['mobile', 'phone', 'smartphone'],
        'laptop': ['laptop', 'notebook', 'computer']
      };

      // Check if search term matches any keyword key
      let searchTerms = [searchLower];
      Object.keys(keywordMap).forEach(key => {
        if (searchLower.includes(key) || key.includes(searchLower)) {
          searchTerms = [...searchTerms, ...keywordMap[key]];
        }
      });

      // Remove duplicates
      searchTerms = [...new Set(searchTerms)];

      where[Sequelize.Op.or] = [
        { name: { [Sequelize.Op.like]: `%${search}%` } },
        { code: { [Sequelize.Op.like]: `%${search}%` } },
        { description: { [Sequelize.Op.like]: `%${search}%` } },
        { sku: { [Sequelize.Op.like]: `%${search}%` } },
        { variant: { [Sequelize.Op.like]: `%${search}%` } },
        // SEC-006: the user's text is passed through sequelize.escape() — never concatenated raw into SQL
        // Search in keywords JSON array
        Sequelize.literal(`JSON_SEARCH(keywords, 'one', ${sequelize.escape(`%${search}%`)}) IS NOT NULL`),
        // Search in related Brand name (category is already filtered)
        // (column is brand_id in the DB; "Product.brandId" made every search fail with "Unknown column")
        Sequelize.literal(`EXISTS (SELECT 1 FROM brands WHERE brands.id = \`Product\`.\`brand_id\` AND brands.name LIKE ${sequelize.escape(`%${search}%`)})`)
      ];

      // Add mapped keywords to search if any
      if (searchTerms.length > 1) {
        searchTerms.forEach(term => {
          if (term !== searchLower) {
            where[Sequelize.Op.or].push({ name: { [Sequelize.Op.like]: `%${term}%` } });
            where[Sequelize.Op.or].push({ description: { [Sequelize.Op.like]: `%${term}%` } });
          }
        });
      }
    }

    // Validate sort field
    const allowedSortFields = [
      'name', 'price', 'rating', 'created_at', 'updatedAt',
      'discountPercentage', 'stock'
    ];
    const validSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'created_at';
    const validSortOrder = ['asc', 'desc'].includes(sortOrder.toLowerCase())
      ? sortOrder.toLowerCase()
      : 'desc';

    const { count, rows: products } = await Product.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset: parseInt(offset),
      order: [[validSortBy, validSortOrder]],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug', 'subcategories']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: User,
          as: 'seller',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    // Get unique subcategories for this category
    const uniqueSubcategories = await Product.findAll({
      where: { categoryId: category.id, isActive: true },
      attributes: [[Sequelize.fn('DISTINCT', Sequelize.col('subcategory')), 'subcategory']],
      raw: true
    }).then(results => results.filter(r => r.subcategory).map(r => r.subcategory));

    // Get brands in this category
    const categoryBrands = await Brand.findAll({
      include: [{
        model: Product,
        as: 'products',
        where: { categoryId: category.id, isActive: true },
        attributes: []
      }],
      attributes: ['id', 'name', 'slug']
    });

    // Compute price range for this category
    const priceRangeResult = await Product.findOne({
      where: { categoryId: category.id, isActive: true },
      attributes: [
        [Sequelize.fn('MIN', Sequelize.col('price')), 'minPrice'],
        [Sequelize.fn('MAX', Sequelize.col('price')), 'maxPrice']
      ],
      raw: true
    });
    const computedMinPrice = priceRangeResult ? parseFloat(priceRangeResult.minPrice || 0) : 0;
    const computedMaxPrice = priceRangeResult ? parseFloat(priceRangeResult.maxPrice || 0) : 0;

    res.status(200).json({
      success: true,
      data: {
        category,
        products,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit)
        },
        filters: {
          subcategory,
          brandId,
          minPrice,
          maxPrice,
          search,
          availability,
          computedMinPrice,
          computedMaxPrice,
          availableSubcategories: uniqueSubcategories,
          availableBrands: categoryBrands
        }
      }
    });
  } catch (error) {
    console.error('Get products by category error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching category products'
    });
  }
};
/**
 * @desc    Create new product with subcategory string validation
 * @route   POST /api/products
 * @access  Private (Admin/Seller)
 */
export const createProduct = async (req, res) => {
  const transaction = await sequelize.transaction();

  try {
    let {
      code,
      name,
      variant,
      description,
      brandId,
      categoryId,
      subcategory, // Changed from subcategoryId to subcategory
      modelId,
      price,
      discountPrice,
      tax,
      stock,
      sku,
      colorsAndImages,
      attributes,
      isFeatured,
      isBestSeller,
      isDealOfTheDay,
      metaTitle,
      metaDescription,
      keywords,
      sellerId,
      rating
    } = req.body;

    console.log('Creating product with data:', {
      code, name, brandId, categoryId, subcategory, price,
      uploadedFilesCount: req.uploadedFiles?.length || 0,
      hasColorsAndImages: !!colorsAndImages,
      sellerId
    });

    // Validate required fields
    if (!code || !name || !brandId || !categoryId || !price || (!modelId && !(req.body.modelCode && req.body.modelName))) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Code, name, brandId, categoryId, price and model (id or modelCode+modelName) are required'
      });
    }

    // Validate subcategory against category's allowed subcategories
    if (subcategory && categoryId) {
      const category = await Category.findByPk(categoryId, { transaction });
      if (category && category.subcategories && category.subcategories.length > 0) {
        if (!category.subcategories.includes(subcategory)) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            message: `Invalid subcategory "${subcategory}" for category "${category.name}". Allowed: ${category.subcategories.join(', ')}`
          });
        }
      }
    }

    // Validate colorsAndImages or uploadedFiles
    const hasColorsAndImages = colorsAndImages &&
      (typeof colorsAndImages === 'string' ? colorsAndImages.trim() : JSON.stringify(colorsAndImages)) !== '{}';
    const hasUploadedFiles = req.uploadedFiles && req.uploadedFiles.length > 0;

    if (!hasColorsAndImages && !hasUploadedFiles) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'colorsAndImages or image files are required'
      });
    }

    // Parse colorsAndImages if provided
    let parsedColorsAndImages = {};
    if (hasColorsAndImages) {
      try {
        parsedColorsAndImages = typeof colorsAndImages === 'string'
          ? JSON.parse(colorsAndImages)
          : colorsAndImages;

        // Validate it's a non-empty object
        if (!parsedColorsAndImages || typeof parsedColorsAndImages !== 'object' ||
          Object.keys(parsedColorsAndImages).length === 0) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            message: 'colorsAndImages must be a non-empty object'
          });
        }
      } catch (error) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: 'Invalid colorsAndImages JSON format'
        });
      }
    }

    // Get brand, category
    const [brand, category] = await Promise.all([
      Brand.findByPk(brandId, { transaction }),
      Category.findByPk(categoryId, { transaction })
    ]);

    if (!brand || !category) {
      await transaction.rollback();
      const missing = [];
      if (!brand) missing.push('brand');
      if (!category) missing.push('category');
      return res.status(404).json({
        success: false,
        message: `${missing.join(', ')} not found`
      });
    }

    // Resolve model info
    let modelCode;
    let modelName;
    if (modelId) {
      const model = await Model.findByPk(modelId, { transaction });
      if (!model) {
        await transaction.rollback();
        return res.status(404).json({ success: false, message: 'Model not found' });
      }
      modelCode = String(model.modelCode || model.code || '');
      modelName = String(model.name || model.modelName || '');
    } else if (req.body.modelCode && req.body.modelName) {
      modelCode = String(req.body.modelCode);
      modelName = String(req.body.modelName);
    } else {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: 'modelId or modelCode+modelName is required' });
    }

    // Generate unique slug
    const baseSlug = generateProductSlug(name, brand.name, modelName, variant);
    let slug = baseSlug;
    let counter = 1;

    while (true) {
      const existingProduct = await Product.findOne({
        where: { slug },
        attributes: ['id'],
        transaction
      });

      if (!existingProduct) break;

      slug = `${baseSlug}-${counter}`;
      counter++;
    }

    // Process uploaded files and merge with colorsAndImages
    let finalColorsAndImages = { ...parsedColorsAndImages };

    if (hasUploadedFiles) {
      console.log('Processing uploaded files:', req.uploadedFiles.length);

      // Optimize each uploaded file sequentially to save memory
      for (let i = 0; i < req.uploadedFiles.length; i++) {
        const file = req.uploadedFiles[i];
        const tempPath = path.join(__dirname, '..', file.url);
        const filename = `prod-${Date.now()}-${i}.webp`;
        const finalUrl = `/uploads/${filename}`;
        const finalPath = path.join(__dirname, '..', 'uploads', filename);

        try {
          await processProductImage(tempPath, finalPath);
          deleteFile(tempPath);
          file.url = finalUrl;
          file.publicId = filename;
        } catch (procErr) {
          console.error(`Failed to process image ${file.url}:`, procErr);
          // Continue with original file if processing fails, or throw if preferred
        }
      }

      // Handle fileColorMapping if provided
      if (req.body.fileColorMapping) {
        let fileColorMapping;
        try {
          fileColorMapping = typeof req.body.fileColorMapping === 'string'
            ? JSON.parse(req.body.fileColorMapping)
            : req.body.fileColorMapping;
          console.log('File color mapping:', fileColorMapping);
        } catch (error) {
          await transaction.rollback();
          return res.status(400).json({
            success: false,
            message: 'Invalid fileColorMapping JSON format'
          });
        }

        // Use for...of instead of forEach for proper error handling
        for (const [colorName, fileIndices] of Object.entries(fileColorMapping)) {
          if (!Array.isArray(fileIndices)) {
            await transaction.rollback();
            return res.status(400).json({
              success: false,
              message: `fileIndices for color "${colorName}" must be an array`
            });
          }

          if (!finalColorsAndImages[colorName]) {
            finalColorsAndImages[colorName] = [];
          }

          // Process each file index
          for (let i = 0; i < fileIndices.length; i++) {
            const fileIndex = fileIndices[i];
            if (fileIndex >= 0 && fileIndex < req.uploadedFiles.length) {
              const file = req.uploadedFiles[fileIndex];
              console.log(`Adding file ${fileIndex} to color "${colorName}":`, file.url);

              finalColorsAndImages[colorName].push({
                url: file.url,
                publicId: file.publicId,
                type: i === 0 ? 'main' : 'gallery',
                alt: file.originalName || `${colorName} image ${i + 1}`
              });
            }
          }
        }
      } else if (req.body.colorName) {
        // Single color specified - add all files to that color
        const colorName = req.body.colorName;
        console.log(`Adding all files to color: "${colorName}"`);

        if (!finalColorsAndImages[colorName]) {
          finalColorsAndImages[colorName] = [];
        }

        req.uploadedFiles.forEach((file, index) => {
          console.log(`Adding file to ${colorName}:`, file.url);

          finalColorsAndImages[colorName].push({
            url: file.url,
            publicId: file.publicId,
            type: index === 0 ? 'main' : 'gallery',
            alt: file.originalName || `${colorName} image ${index + 1}`
          });
        });
      } else {
        // Default: Add all uploaded files to a default color
        const defaultColor = req.body.defaultColor || 'Default';
        console.log(`Adding all files to default color: "${defaultColor}"`);

        if (!finalColorsAndImages[defaultColor]) {
          finalColorsAndImages[defaultColor] = [];
        }

        req.uploadedFiles.forEach((file, index) => {
          console.log(`Adding file to ${defaultColor}:`, file.url);

          finalColorsAndImages[defaultColor].push({
            url: file.url,
            publicId: file.publicId,
            type: index === 0 ? 'main' : 'gallery',
            alt: file.originalName || `${defaultColor} image ${index + 1}`
          });
        });
      }
    }

    // Validate finalColorsAndImages has at least one color with images
    if (Object.keys(finalColorsAndImages).length === 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'At least one color with images is required'
      });
    }

    // Validate each color has at least one image
    for (const [colorName, images] of Object.entries(finalColorsAndImages)) {
      if (!Array.isArray(images) || images.length === 0) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: `Color "${colorName}" must have at least one image`
        });
      }

      // Ensure each color has exactly one main image
      const mainImages = images.filter(img => img.type === 'main');
      if (mainImages.length !== 1) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: `Color "${colorName}" must have exactly one main image`
        });
      }

      // Log image URLs for debugging
      console.log(`Color "${colorName}" has ${images.length} images:`);
      images.forEach((img, idx) => {
        console.log(`  ${idx + 1}. ${img.url} (${img.type})`);
      });
    }

    // Parse stock - should match colors in colorsAndImages
    let parsedStock = {};
    const colorNames = Object.keys(finalColorsAndImages);

    if (stock) {
      if (typeof stock === 'string') {
        try {
          parsedStock = JSON.parse(stock);

          // Validate parsed stock matches color structure
          if (typeof parsedStock !== 'object' || parsedStock === null) {
            throw new Error('Invalid stock format');
          }
        } catch (error) {
          // If not valid JSON or not an object, treat as single number
          const stockValue = parseInt(stock) || 0;
          colorNames.forEach(colorName => {
            parsedStock[colorName] = stockValue;
          });
        }
      } else if (typeof stock === 'object' && stock !== null) {
        parsedStock = stock;
      } else {
        // Single number - distribute to all colors
        const stockValue = parseInt(stock) || 0;
        colorNames.forEach(colorName => {
          parsedStock[colorName] = stockValue;
        });
      }
    }

    // Ensure stock exists for all colors with default value 0
    colorNames.forEach(colorName => {
      if (parsedStock[colorName] === undefined || isNaN(parsedStock[colorName])) {
        parsedStock[colorName] = 0;
      }
    });

    // Parse other fields
    const parsedPrice = parseFloat(price);
    const parsedDiscountPrice = discountPrice ? parseFloat(discountPrice) : null;
    const parsedTax = tax ? parseFloat(tax) : 0;
    const parsedRating = 0; // LOG-024: a new product has no reviews; the rating is computed from reviews, never taken from the client

    if (isNaN(parsedPrice) || parsedPrice < 0) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Price must be a valid positive number'
      });
    }

    if (parsedDiscountPrice !== null && (isNaN(parsedDiscountPrice) || parsedDiscountPrice < 0)) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Discount price must be a valid positive number'
      });
    }

    // LOG-024: the discount price cannot be above the price (that gave a negative discount percentage)
    const pricingCheck = checkPricing(parsedPrice, parsedDiscountPrice);
    if (!pricingCheck.ok) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: pricingCheck.message });
    }

    // LOG-024: per-colour stock must be a whole number >= 0
    const stockCheck = normalizeStockMap(parsedStock);
    if (!stockCheck.ok) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: stockCheck.message });
    }
    parsedStock = stockCheck.stock;

    // Parse attributes and keywords
    let parsedAttributes = {};
    let parsedKeywords = [];

    try {
      parsedAttributes = attributes ?
        (typeof attributes === 'string' ? JSON.parse(attributes) : attributes) :
        {};
    } catch (error) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Invalid attributes JSON format'
      });
    }

    try {
      parsedKeywords = keywords ?
        (typeof keywords === 'string' ? JSON.parse(keywords) : keywords) :
        [];
    } catch (error) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: 'Invalid keywords JSON format'
      });
    }

    // Determine if featured, best seller, or deal of the day
    const isProductFeatured = isFeatured === true || isFeatured === 'true' || isFeatured === '1';
    const isProductBestSeller = isBestSeller === true || isBestSeller === 'true' || isBestSeller === '1';
    const isProductDealOfTheDay = isDealOfTheDay === true || isDealOfTheDay === 'true' || isDealOfTheDay === '1';

    // Handle sellerId - ALWAYS use the authenticated user's ID
    const sellerIdValue = req.user?.id || null;
    console.log('Using sellerId from authenticated user:', sellerIdValue);
    // Create product with subcategory string
    const product = await Product.create({
      code,
      name,
      variant: variant || null,
      slug,
      description: description || null,
      brandId,
      categoryId,
      subcategory: subcategory || null, // Changed
      modelCode,
      modelName,
      price: parsedPrice,
      discountPrice: parsedDiscountPrice,
      tax: parsedTax,
      rating: parsedRating,
      stock: parsedStock,
      sku: sku || `PROD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      colorsAndImages: finalColorsAndImages,
      attributes: parsedAttributes,
      sellerId: sellerIdValue,
      isFeatured: isProductFeatured,
      isBestSeller: isProductBestSeller,
      isDealOfTheDay: isProductDealOfTheDay,
      metaTitle: metaTitle || null,
      metaDescription: metaDescription || null,
      keywords: parsedKeywords
    }, { transaction });

    await transaction.commit();
    invalidateProductCaches(); // PERF-002

    console.log('Product created successfully:', {
      id: product.id,
      name: product.name,
      subcategory: product.subcategory,
      colorsCount: Object.keys(finalColorsAndImages).length,
      imagesCount: Object.values(finalColorsAndImages).flat().length
    });

    res.status(201).json({
      success: true,
      message: 'Product created successfully',
      data: product
    });
  } catch (error) {
    // Ensure transaction is rolled back
    if (transaction && !transaction.finished) {
      await transaction.rollback();
    }

    console.error('Create product error:', error);
    if (error.original) {
      console.error('Original DB Error:', error.original);
    }

    // Handle specific errors
    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors[0]?.path || 'unknown';
      return res.status(400).json({
        success: false,
        message: `${field} already exists`
      });
    }

    if (error.name === 'SequelizeValidationError') {
      const messages = error.errors.map(err => err.message);
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: messages
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error while creating product',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

/**
 * @desc    Update product
 * @route   PUT /api/products/:id
 * @access  Private (Admin/Seller)
 */
export const updateProduct = async (req, res) => {
  const transaction = await sequelize.transaction();
  const newUploadIds = []; // FILE-002: files stored by this request (removed again if the update does not commit)

  try {
    const product = await Product.findByPk(req.params.id, { transaction });

    if (!product) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // FIXED AUTHORIZATION LOGIC:
    // Since middleware already ensures admin/subadmin, we need to check if subadmin is updating their own product
    // Admin can update any product, subadmin can only update their own products
    const isOwner = product.sellerId === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const isSubadmin = req.user.role === 'subadmin';

    // If user is subadmin and NOT the owner of the product, deny access
    // ALLOW SUBADMINS to edit any product (Relaxed for this use case)
    // if (isSubadmin && !isOwner) {
    //   await transaction.rollback();
    //   return res.status(403).json({
    //     success: false,
    //     message: 'Subadmins can only update their own products'
    //   });
    // }

    // FILE-002: image set before this update (taken now, later code may change the loaded row)
    const oldImageIds = collectProductImageIds(product);

    const updateData = { ...req.body };

    // CRITICAL FIX: Remove sellerId from update data - product seller shouldn't change
    // The frontend is sending sellerId: "1" which causes foreign key constraint error
    delete updateData.sellerId;
    delete updateData.seller_id;
    // LOG-024: computed / internal fields can never be set from the request (rating and totalReviews come from the reviews)
    PRODUCT_READONLY_FIELDS.forEach((field) => { delete updateData[field]; });

    // Support updating model via modelId (legacy) or direct modelCode/modelName
    if (updateData.modelId) {
      // Resolve model to its code/name
      const model = await Model.findByPk(updateData.modelId, { transaction });
      if (!model) {
        await transaction.rollback();
        return res.status(404).json({ success: false, message: 'Model not found' });
      }
      updateData.modelCode = model.modelCode || model.modelCode;
      updateData.modelName = model.name || model.modelName || '';
      delete updateData.modelId;
    }

    // Handle colorsAndImages update
    if (updateData.colorsAndImages) {
      try {
        updateData.colorsAndImages = typeof updateData.colorsAndImages === 'string'
          ? JSON.parse(updateData.colorsAndImages)
          : updateData.colorsAndImages;
      } catch (error) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: 'Invalid colorsAndImages JSON format'
        });
      }

      // SEC-007: never trust a client-sent publicId (it is used later to delete files).
      // Re-derive it on the server from the image URL; anything outside uploads/ gets no publicId.
      if (updateData.colorsAndImages && typeof updateData.colorsAndImages === 'object') {
        for (const images of Object.values(updateData.colorsAndImages)) {
          if (!Array.isArray(images)) continue;
          for (const img of images) {
            if (img && typeof img === 'object') {
              img.publicId = toUploadPublicId(img.url);
            }
          }
        }
      }
    }

    // Handle stock update (should match colors)
    if (updateData.stock) {
      try {
        updateData.stock = typeof updateData.stock === 'string'
          ? JSON.parse(updateData.stock)
          : updateData.stock;
      } catch (error) {
        // If not JSON, keep as is
      }
      // LOG-024: per-colour stock must be a whole number >= 0
      if (updateData.stock && typeof updateData.stock === 'object') {
        const stockCheck = normalizeStockMap(updateData.stock);
        if (!stockCheck.ok) {
          await transaction.rollback();
          return res.status(400).json({ success: false, message: stockCheck.message });
        }
        updateData.stock = stockCheck.stock;
      }
    }

    // Parse JSON fields
    if (updateData.attributes) {
      try {
        updateData.attributes = typeof updateData.attributes === 'string'
          ? JSON.parse(updateData.attributes)
          : updateData.attributes;
      } catch (error) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: 'Invalid attributes JSON format'
        });
      }
    }

    if (updateData.keywords) {
      try {
        updateData.keywords = typeof updateData.keywords === 'string'
          ? JSON.parse(updateData.keywords)
          : updateData.keywords;
      } catch (error) {
        await transaction.rollback();
        return res.status(400).json({
          success: false,
          message: 'Invalid keywords JSON format'
        });
      }
    }

    // Calculate discountPercentage before saving
    let newPrice = updateData.price !== undefined ? parseFloat(updateData.price) : parseFloat(product.price);
    let newDiscountPrice = updateData.discountPrice !== undefined ? 
      (updateData.discountPrice && updateData.discountPrice !== '' ? parseFloat(updateData.discountPrice) : null) : 
      (product.discountPrice ? parseFloat(product.discountPrice) : null);
      
    // LOG-024: same price rules as create (the combination of the new and the stored values is checked)
    const pricingCheck = checkPricing(newPrice, newDiscountPrice);
    if (!pricingCheck.ok) {
      await transaction.rollback();
      return res.status(400).json({ success: false, message: pricingCheck.message });
    }

    if (newDiscountPrice && newPrice && newDiscountPrice > 0) {
      const discount = ((newPrice - newDiscountPrice) / newPrice) * 100;
      updateData.discountPercentage = parseFloat(discount.toFixed(2));
    } else {
      updateData.discountPercentage = null;
    }

    // Handle uploaded files for colorsAndImages (FILE-002: after every other validation, so a rejected request stores nothing)
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      let fileColorMapping = null;
      let mappingError = null;

      if (req.body.fileColorMapping) {
        try {
          fileColorMapping = typeof req.body.fileColorMapping === 'string'
            ? JSON.parse(req.body.fileColorMapping)
            : req.body.fileColorMapping;
        } catch (error) {
          mappingError = 'Invalid fileColorMapping JSON format';
        }
        if (!mappingError && (!fileColorMapping || typeof fileColorMapping !== 'object' ||
            !Object.values(fileColorMapping).every(Array.isArray))) {
          mappingError = 'fileColorMapping must map each color to an array of file indices';
        }
      } else if (!req.body.colorName) {
        // Previously such files were stored on disk and silently never referenced
        mappingError = 'Uploaded images need fileColorMapping or colorName so they can be attached to a color';
      }

      if (mappingError) {
        await transaction.rollback();
        await removeUploadedFiles(req.uploadedFiles);
        return res.status(400).json({ success: false, message: mappingError });
      }

      // Same optimisation as on create (resize + webp)
      await optimizeUploadedImages(req.uploadedFiles);
      req.uploadedFiles.forEach((f) => newUploadIds.push(f.publicId));

      let finalColorsAndImages = updateData.colorsAndImages ||
        JSON.parse(JSON.stringify(parseJsonField(product.colorsAndImages) || {}));

      if (fileColorMapping) {
        // Map files to specific colors
        Object.entries(fileColorMapping).forEach(([colorName, fileIndices]) => {
          if (!finalColorsAndImages[colorName]) {
            finalColorsAndImages[colorName] = [];
          }

          fileIndices.forEach((fileIndex, imgIndex) => {
            if (req.uploadedFiles[fileIndex]) {
              finalColorsAndImages[colorName].push({
                url: req.uploadedFiles[fileIndex].url,
                publicId: req.uploadedFiles[fileIndex].publicId,
                type: imgIndex === 0 ? 'main' : 'gallery',
                alt: req.uploadedFiles[fileIndex].originalName || `${colorName} image ${imgIndex + 1}`
              });
            }
          });
        });
      } else {
        // Add all files to specified color
        const colorName = req.body.colorName;
        if (!finalColorsAndImages[colorName]) {
          finalColorsAndImages[colorName] = [];
        }
        req.uploadedFiles.forEach((file, index) => {
          finalColorsAndImages[colorName].push({
            url: file.url,
            publicId: file.publicId,
            type: index === 0 ? 'main' : 'gallery',
            alt: file.originalName || `${colorName} image ${index + 1}`
          });
        });
      }

      updateData.colorsAndImages = finalColorsAndImages;
    }

    // Update product WITHOUT sellerId
    await product.update(updateData, { transaction });

    await transaction.commit();
    invalidateProductCaches(); // PERF-002

    // FILE-002: files of images that were removed or replaced are deleted only now that the update is committed
    if (updateData.colorsAndImages !== undefined) {
      const keptIds = new Set(collectProductImageIds({ colorsAndImages: updateData.colorsAndImages }));
      const removedIds = oldImageIds.filter((id) => !keptIds.has(id));
      if (removedIds.length > 0) await cleanupImageFiles(removedIds, product.id);
    }

    const updatedProduct = await Product.findByPk(req.params.id, {
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      message: 'Product updated successfully',
      data: updatedProduct
    });
  } catch (error) {
    const committed = transaction.finished === 'commit';
    if (!transaction.finished) await transaction.rollback();
    if (!committed) await removeUploadedFiles(newUploadIds.map((publicId) => ({ publicId })));
    console.error('Update product error:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      const field = error.errors[0].path;
      return res.status(400).json({
        success: false,
        message: `${field} already exists`
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error while updating product'
    });
  }
};

/**
 * FILE-001: upload paths (relative to uploads/) of every image a product references.
 */
const parseJsonField = (v) => {
  for (let i = 0; i < 3 && typeof v === 'string'; i++) {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return v && typeof v === 'object' ? v : null;
};

const collectProductImageIds = (product) => {
  const ids = new Set();
  const colors = parseJsonField(product.colorsAndImages);
  for (const images of Object.values(colors || {})) {
    if (!Array.isArray(images)) continue;
    for (const img of images) {
      const id = img && (img.publicId || img.url) ? toUploadPublicId(img.publicId || img.url) : null;
      if (id) ids.add(id);
    }
  }
  return [...ids];
};

/** Image ids still used by any product other than excludeProductId (a file shared with another product must stay). */
const getReferencedImageIds = async (excludeProductId) => {
  const others = await Product.findAll({
    attributes: ['id', 'colorsAndImages'],
    where: { id: { [Sequelize.Op.ne]: excludeProductId } }
  });
  const used = new Set();
  for (const p of others) collectProductImageIds(p).forEach((id) => used.add(id));
  return used;
};

/**
 * Of the candidate image ids, the ones that can safely be deleted: not used by another product and not
 * referenced by any order (order items keep an image URL snapshot for order history).
 */
const getUnusedImageIds = async (candidateIds, excludeProductId) => {
  if (!candidateIds.length) return [];
  const used = await getReferencedImageIds(excludeProductId);
  const unused = [];
  for (const id of candidateIds) {
    if (used.has(id)) continue;
    const inOrders = await Order.count({
      where: Sequelize.where(Sequelize.cast(Sequelize.col('order_items'), 'CHAR'), { [Sequelize.Op.like]: `%${path.posix.basename(id)}%` })
    });
    if (inOrders === 0) unused.push(id);
  }
  return unused;
};

/** Best-effort removal of image files after a committed change (never throws). */
const cleanupImageFiles = async (candidateIds, excludeProductId) => {
  try {
    const removable = await getUnusedImageIds(candidateIds, excludeProductId);
    if (removable.length > 0) await deleteImages(removable);
  } catch (fileError) {
    console.error('Image files could not be cleaned up:', fileError.message);
  }
};

/** Delete files that were just uploaded for a request that is not going to use them (never throws). */
const removeUploadedFiles = async (files = []) => {
  try {
    const ids = files.map((f) => f && f.publicId).filter(Boolean);
    if (ids.length > 0) await deleteImages(ids);
  } catch (fileError) {
    console.error('Uploaded files could not be removed:', fileError.message);
  }
};

/** Same webp optimisation as createProduct: resize, convert, drop the temp file. Mutates file.url / file.publicId. */
const optimizeUploadedImages = async (files) => {
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const tempPath = path.join(__dirname, '..', file.url);
    const filename = `prod-${Date.now()}-${i}-${crypto.randomBytes(3).toString('hex')}.webp`;
    const finalPath = path.join(__dirname, '..', 'uploads', filename);
    try {
      await processProductImage(tempPath, finalPath);
      deleteFile(tempPath);
      file.url = `/uploads/${filename}`;
      file.publicId = filename;
    } catch (procErr) {
      console.error(`Failed to process image ${file.url}:`, procErr.message);
      // keep the original upload if it cannot be optimised
    }
  }
};

/**
 * @desc    Delete product
 * @route   DELETE /api/products/:id
 * @access  Private (Admin/Seller)
 */
export const deleteProduct = async (req, res) => {
  // SEC-017: a permanent delete (?hardDelete=true) is admin-only; subadmins can deactivate
  if (req.query.hardDelete === 'true' && !adminOnlyAction(req, res, 'Permanently deleting a product')) return;
  const transaction = await sequelize.transaction();

  try {
    const product = await Product.findByPk(req.params.id, { transaction });

    if (!product) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // Check ownership (admin or seller)
    // Fixed logic: AND instead of OR. If NOT admin AND NOT subadmin, then check owner.
    if ((req.user.role !== 'admin' && req.user.role !== 'subadmin') && product.sellerId !== req.user.id) {
      await transaction.rollback();
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this product'
      });
    }

    const hardDelete = req.query.hardDelete === 'true';

    // FILE-001: image files are only removed for a hard delete, and only after the delete is committed
    // (a deactivated product keeps its images so it can be re-activated; a failed delete loses nothing).
    const productId = product.id;
    const imageIds = hardDelete ? collectProductImageIds(product) : [];

    if (hardDelete) {
      await product.destroy({ transaction });
    } else {
      await product.update({ isActive: false }, { transaction });
    }

    await transaction.commit();
    invalidateProductCaches(); // PERF-002

    // Best effort: a storage problem must not turn an already committed delete into an error
    if (imageIds.length > 0) await cleanupImageFiles(imageIds, productId);

    res.status(200).json({
      success: true,
      message: `Product ${hardDelete ? 'deleted' : 'deactivated'} successfully`
    });
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    console.error('Delete product error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting product'
    });
  }
};

/**
 * @desc    Get featured products
 * @route   GET /api/products/featured
 * @access  Public
 */
export const getFeaturedProducts = async (req, res) => {
  try {
    const products = await Product.findAll({
      where: {
        isFeatured: true,
        isActive: true,
        availability: true
      },
      limit: 20,
      order: [['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: products
    });
  } catch (error) {
    console.error('Get featured products error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching featured products'
    });
  }
};

/**
 * @desc    Get best seller products
 * @route   GET /api/products/best-sellers
 * @access  Public
 */
export const getBestSellers = async (req, res) => {
  try {
    const { limit } = getPagination(req.query, { defaultLimit: 20 }); // PERF-001: capped page size

    const products = await Product.findAll({
      where: {
        isBestSeller: true,
        isActive: true,
        availability: true
      },
      limit: parseInt(limit),
      order: [['rating', 'DESC'], ['totalReviews', 'DESC'], ['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: products
    });
  } catch (error) {
    console.error('Get best sellers error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching best sellers'
    });
  }
};

/**
 * @desc    Get deal of the day products
 * @route   GET /api/products/deal-of-the-day
 * @access  Public
 */
export const getDealOfTheDay = async (req, res) => {
  try {
    const { limit } = getPagination(req.query, { defaultLimit: 20 }); // PERF-001: capped page size

    const products = await Product.findAll({
      where: {
        isDealOfTheDay: true,
        isActive: true,
        availability: true
      },
      limit: parseInt(limit),
      order: [['discountPercentage', 'DESC'], ['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: products
    });
  } catch (error) {
    console.error('Get deal of the day error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching deal of the day'
    });
  }
};

/**
 * @desc    Get new arrivals (recently added products)
 * @route   GET /api/products/new-arrivals
 * @access  Public
 */
export const getNewArrivals = async (req, res) => {
  try {
    const { limit } = getPagination(req.query, { defaultLimit: 20 }); // PERF-001: capped page size

    const products = await Product.findAll({
      where: {
        isActive: true,
        availability: true
      },
      limit: parseInt(limit),
      order: [['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: products
    });
  } catch (error) {
    console.error('Get new arrivals error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching new arrivals'
    });
  }
};

/**
 * @desc    Get related products
 * @route   GET /api/products/:id/related
 * @access  Public
 */
export const getRelatedProducts = async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    const relatedProducts = await Product.findAll({
      where: {
        categoryId: product.categoryId,
        brandId: product.brandId,
        id: { [Sequelize.Op.ne]: product.id },
        isActive: true,
        availability: true
      },
      limit: 10,
      order: [['rating', 'DESC'], ['created_at', 'DESC']],
      include: [
        {
          model: Category,
          as: 'category',
          attributes: ['id', 'name', 'slug']
        },
        {
          model: Brand,
          as: 'brand',
          attributes: ['id', 'name', 'slug']
        }
      ]
    });

    res.status(200).json({
      success: true,
      data: relatedProducts
    });
  } catch (error) {
    console.error('Get related products error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching related products'
    });
  }
};

/**
 * @desc    Update product stock
 * @route   PUT /api/products/:id/stock
 * @access  Private (Admin/Seller)
 */
export const updateProductStock = async (req, res) => {
  try {
    const product = await Product.findByPk(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    // LOG-024: same rule as updateProduct - admins and subadmins may change stock, other users only their own products
    if (req.user.role !== 'admin' && req.user.role !== 'subadmin' && product.sellerId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this product'
      });
    }

    const { stock, colorName, operation = 'set' } = req.body;
    if (!['set', 'increment', 'decrement'].includes(operation)) {
      return res.status(400).json({ success: false, message: 'operation must be set, increment or decrement' });
    }

    // Handle JSON stock structure (per color)
    if (stock !== undefined) {
      let parsedStock = {};

      // If stock is a JSON string or object, parse it
      if (typeof stock === 'string') {
        try {
          parsedStock = JSON.parse(stock);
        } catch (error) {
          // If not valid JSON, treat as single number for backward compatibility
          const stockValue = parseInt(stock);
          if (isNaN(stockValue)) {
            return res.status(400).json({
              success: false,
              message: 'Valid stock value is required'
            });
          }
          // If colorName is provided, update that color's stock
          if (colorName) {
            parsedStock = { ...(product.stock || {}), [colorName]: stockValue };
          } else {
            // Distribute to all colors
            const colors = product.colorsAndImages ? Object.keys(product.colorsAndImages) : [];
            if (colors.length === 0) {
              parsedStock = { default: stockValue };
            } else {
              colors.forEach(color => {
                parsedStock[color] = stockValue;
              });
            }
          }
        }
      } else if (typeof stock === 'object' && stock !== null) {
        parsedStock = stock;
      } else {
        // Single number
        const stockValue = parseInt(stock);
        if (isNaN(stockValue)) {
          return res.status(400).json({
            success: false,
            message: 'Valid stock value is required'
          });
        }

        if (colorName) {
          parsedStock = { ...(product.stock || {}), [colorName]: stockValue };
        } else {
          const colors = product.colorsAndImages ? Object.keys(product.colorsAndImages) : [];
          if (colors.length === 0) {
            parsedStock = { default: stockValue };
          } else {
            colors.forEach(color => {
              parsedStock[color] = stockValue;
            });
          }
        }
      }

      // LOG-024: no negative quantities - neither as a new value (set) nor as a change amount (increment / decrement)
      const stockCheck = normalizeStockMap(parsedStock);
      if (!stockCheck.ok) {
        return res.status(400).json({ success: false, message: stockCheck.message });
      }
      parsedStock = stockCheck.stock;
      if (operation !== 'set' && !colorName) {
        return res.status(400).json({ success: false, message: 'colorName is required for increment / decrement' });
      }

      // Apply operation if specified
      if (operation !== 'set' && colorName) {
        // LOG-024: the change is applied to the stored stock of that colour and the other colours are kept
        // (before, the saved stock became a map with only this colour in it)
        const storedStock = parseStock(product.stock);
        const currentStock = Number(storedStock[colorName]) || 0;
        const delta = Number(parsedStock[colorName]) || 0;
        const newValue = operation === 'increment' ? currentStock + delta : Math.max(0, currentStock - delta);
        if (newValue > 1_000_000) {
          return res.status(400).json({ success: false, message: `Stock for "${colorName}" is too large` });
        }
        parsedStock = { ...storedStock, [colorName]: newValue };
      }

      await product.update({ stock: parsedStock });
      invalidateProductCaches(); // PERF-002

      res.status(200).json({
        success: true,
        message: 'Stock updated successfully',
        data: {
          id: product.id,
          name: product.name,
          oldStock: product.stock,
          newStock: parsedStock,
          operation
        }
      });
    } else {
      return res.status(400).json({
        success: false,
        message: 'Stock value is required'
      });
    }
  } catch (error) {
    console.error('Update product stock error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while updating product stock'
    });
  }
};
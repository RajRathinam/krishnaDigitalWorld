import { adminOnlyAction } from '../middleware/permissions.js'; // SEC-017
import { Brand, Product } from '../models/index.js';
import { generateSlug } from '../utils/slugGenerator.js';
import { removeStoredFiles } from '../utils/fileCleanup.js';

/**
 * @desc    Get all brands
 * @route   GET /api/brands
 * @access  Public
 */
export const getBrands = async (req, res) => {
  try {
    const brands = await Brand.findAll({
      where: { isActive: true },
      order: [['name', 'ASC']]
    });

    res.status(200).json({
      success: true,
      data: brands
    });
  } catch (error) {
    console.error('Get brands error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching brands'
    });
  }
};

/**
 * @desc    Get single brand
 * @route   GET /api/brands/:id
 * @access  Public
 */
export const getBrand = async (req, res) => {
  try {
    const brand = await Brand.findByPk(req.params.id, {
      include: [
        {
          model: Product,
          as: 'products',
          where: { isActive: true },
          required: false,
          attributes: ['id', 'name', 'slug', 'price', 'images'],
          limit: 10
        }
      ]
    });

    if (!brand) {
      return res.status(404).json({
        success: false,
        message: 'Brand not found'
      });
    }

    res.status(200).json({
      success: true,
      data: brand
    });
  } catch (error) {
    console.error('Get brand error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching brand'
    });
  }
};

/**
 * @desc    Create new brand
 * @route   POST /api/brands
 * @access  Private (Admin)
 */
export const createBrand = async (req, res) => {
  try {
    const { name, description } = req.body;

    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Brand name is required'
      });
    }

    // Generate unique slug
    const existingSlugs = await Brand.findAll({
      attributes: ['slug'],
      raw: true
    }).then(brands => brands.map(b => b.slug));

    const slug = generateSlug(name, existingSlugs);

    // Process logo if uploaded
    let logo = null;
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      logo = req.uploadedFiles[0].url;
    }

    // Create brand
    const brand = await Brand.create({
      name,
      slug,
      description: description || null,
      logo,
      isActive: true
    });

    res.status(201).json({
      success: true,
      message: 'Brand created successfully',
      data: brand
    });
  } catch (error) {
    console.error('Create brand error:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({
        success: false,
        message: 'Brand name or slug already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error while creating brand'
    });
  }
};

/**
 * @desc    Update brand
 * @route   PUT /api/brands/:id
 * @access  Private (Admin)
 */
export const updateBrand = async (req, res) => {
  // FILE-003: old logo is deleted only after the update is saved; the new upload of a failed update is removed again
  const newLogo = req.uploadedFiles && req.uploadedFiles.length > 0 ? req.uploadedFiles[0].url : null;
  let saved = false;
  try {
    const brand = await Brand.findByPk(req.params.id);

    if (!brand) {
      await removeStoredFiles([newLogo]);
      return res.status(404).json({
        success: false,
        message: 'Brand not found'
      });
    }

    // Process logo update
    const oldLogo = brand.logo;
    if (req.uploadedFiles && req.uploadedFiles.length > 0) {
      req.body.logo = req.uploadedFiles[0].url;
    }

    // Update brand
    await brand.update(req.body);
    saved = true;

    // The record now points at the new logo, so the old file can go
    if (newLogo && oldLogo && oldLogo.startsWith('/uploads/')) {
      await removeStoredFiles([oldLogo], { keep: [newLogo] });
    }

    res.status(200).json({
      success: true,
      message: 'Brand updated successfully',
      data: brand
    });
  } catch (error) {
    if (!saved) await removeStoredFiles([newLogo]);
    console.error('Update brand error:', error);

    if (error.name === 'SequelizeUniqueConstraintError') {
      return res.status(400).json({
        success: false,
        message: 'Brand name or slug already exists'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Server error while updating brand'
    });
  }
};

/**
 * @desc    Delete brand
 * @route   DELETE /api/brands/:id
 * @access  Private (Admin)
 */
export const deleteBrand = async (req, res) => {
  // SEC-017: a permanent delete (?hardDelete=true) is admin-only; subadmins can deactivate
  if (req.query.hardDelete === 'true' && !adminOnlyAction(req, res, 'Permanently deleting a brand')) return;
  try {
    const brand = await Brand.findByPk(req.params.id);

    if (!brand) {
      return res.status(404).json({
        success: false,
        message: 'Brand not found'
      });
    }

    // Check if brand has products
    const productCount = await Product.count({
      where: { brandId: brand.id }
    });

    if (productCount > 0) {
      return res.status(400).json({
        success: false,
        message: 'Cannot delete brand with existing products'
      });
    }

    // FILE-005: the logo stays on a soft delete (the brand can be re-activated) and is removed only after a committed hard delete
    const hardDelete = req.query.hardDelete === 'true';
    const logo = brand.logo;
    if (hardDelete) {
      await brand.destroy();
      if (logo && logo.startsWith('/uploads/')) await removeStoredFiles([logo]);
    } else {
      await brand.update({ isActive: false });
    }

    res.status(200).json({
      success: true,
      message: `Brand ${req.query.hardDelete === 'true' ? 'deleted' : 'deactivated'} successfully`
    });
  } catch (error) {
    console.error('Delete brand error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while deleting brand'
    });
  }
};
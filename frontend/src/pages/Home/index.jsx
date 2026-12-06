import React from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { categories } from '../../data/categories';
import {
  BookOpen,
  Bike,
  Laptop,
  Bed,
  FlaskConical,
  Shirt,
  Dumbbell,
  UtensilsCrossed,
  Luggage,
  Palette,
  Lamp,
  Package,
  Boxes,
  ArrowRight,
  MessageSquare,
  Repeat,
  SearchCheck,
} from 'lucide-react';
import './Home.css';

const ICON_MAP = {
  BookOpen,
  Bike,
  Laptop,
  Bed,
  FlaskConical,
  Shirt,
  Dumbbell,
  UtensilsCrossed,
  Luggage,
  Palette,
  Lamp,
  Package,
  Boxes,
};

export default function Home() {
  return (
    <div className="home">
      <section className="hero">
        <div className="container hero-container">
          <div className="hero-eyebrow">
            <span className="hero-eyebrow-dot" aria-hidden="true" />
            <span>Chandigarh University Campus Marketplace</span>
          </div>

          <h1 className="hero-title">
            Good finds. Better prices.{' '}
            <span className="hero-title-accent">Right on campus.</span>
          </h1>

          <p className="hero-subtitle">
            Buy, sell, rent, and request textbooks, cycles, gadgets, and hostel essentials directly
            with fellow students — all in one campus space.
          </p>

          <div className="hero-cta">
            <Link to="/marketplace">
              <Button variant="primary" size="lg">
                Explore Marketplace
                <ArrowRight size={17} aria-hidden="true" />
              </Button>
            </Link>
            <Link to="/sell">
              <Button variant="outline" size="lg">
                Sell an Item
              </Button>
            </Link>
          </div>

          <div className="hero-secondary-link-wrap">
            <Link to="/requests" className="hero-secondary-link">
              Looking for something specific? Browse Campus Requests
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="hero-highlights" aria-label="Marketplace capabilities">
            <div className="hero-highlight-item">
              <Repeat size={16} aria-hidden="true" />
              <span>Buy, Sell &amp; Daily Rentals</span>
            </div>
            <div className="hero-highlight-item">
              <SearchCheck size={16} aria-hidden="true" />
              <span>Student-Posted Campus Requests</span>
            </div>
            <div className="hero-highlight-item">
              <MessageSquare size={16} aria-hidden="true" />
              <span>Direct Real-Time Messaging</span>
            </div>
          </div>
        </div>
      </section>

      <section className="categories container" aria-labelledby="categories-heading">
        <div className="section-header">
          <div className="section-eyebrow">Campus Catalog</div>
          <h2 id="categories-heading" className="section-title">
            Browse by Category
          </h2>
          <p className="section-subtitle">
            Explore items organized across 13 campus categories, from semester textbooks to hostel essentials.
          </p>
        </div>

        <div className="category-grid">
          {categories.map((cat) => {
            const Icon = ICON_MAP[cat.iconName] || Boxes;
            return (
              <Link
                to={`/marketplace?cat=${encodeURIComponent(cat.name)}`}
                key={cat.id}
                className="category-link"
              >
                <article className="category-card">
                  <div className="category-card-top">
                    <div className="category-icon-wrapper">
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <span className="category-tag">{cat.tag}</span>
                  </div>

                  <div className="category-content">
                    <h3 className="category-name">{cat.name}</h3>
                    <p className="category-desc">{cat.description}</p>
                  </div>

                  <div className="category-footer">
                    <span className="category-action">
                      Explore
                      <ArrowRight size={14} className="arrow-icon" aria-hidden="true" />
                    </span>
                  </div>
                </article>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
